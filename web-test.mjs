#!/usr/bin/env node
/**
 * 웹 회귀 시험(2.0 · 커플 앱) — 개발 웹에서 주요 화면이 열리는지 본다. 약 1분.
 *
 *   EXPO_PUBLIC_APP_ENV=development npx expo start --web --port 8082   (먼저 띄워 둔다)
 *   HEADLESS=1 node web-test.mjs                                        (WEB_BASE 로 주소를 바꿀 수 있다)
 *
 * 개발 웹은 운영 DB 에 붙는다 → 서버에 쓰는 요청은 모두 막는다. 저장까지 보는 시험은 여기 넣지 않는다.
 * 로그인은 이미 상대와 연결된 시험 계정 e2e-web-pro 로 한다.
 */
import { chromium } from 'playwright';
import { e2ePassword } from './scripts/lib/e2e-credentials.mjs';

const BASE = process.env.WEB_BASE ?? 'http://localhost:8082';
const PHONE = { width: 390, height: 844 };
const results = [];
const id = (name) => `[data-testid="${name}"]`;

/** 시험 하나 — 실패해도 다음으로 넘어간다. 통과했는지 돌려준다 */
async function check(name, run) {
  try {
    await run();
    results.push(true);
    console.log(`  ✓ ${name}`);
    return true;
  } catch (err) {
    results.push(false);
    console.log(`  ✗ ${name}: ${String(err.message).split('\n')[0]}`);
    return false;
  }
}

/** 새 창 — 콘솔 오류를 모으고, 쓰는 요청을 막는다(RPC 는 읽기에도 쓰여 통과시킨다) */
async function open(browser) {
  const context = await browser.newContext({ viewport: PHONE, locale: 'ko-KR', timezoneId: 'Asia/Seoul' });
  const page = await context.newPage();
  const crashes = [];
  page.on('pageerror', (err) => crashes.push(err.message));
  await page.route('**/functions/v1/**', (route) => route.abort());
  await page.route('**/rest/v1/**', (route) => {
    const request = route.request();
    // 시험 계정이 옛 그룹 공간에 들어 있어 뜨는 안내가 화면을 덮지 않게
    if (request.url().includes('spaces.type=eq.group')) return route.fulfill({ json: [] });
    if (['GET', 'HEAD', 'OPTIONS'].includes(request.method()) || request.url().includes('/rpc/')) return route.continue();
    return route.fulfill({ status: 204, body: '' });
  });
  /** 주소를 열고 그 화면의 표시가 보일 때까지 */
  const visit = async (url, testId) => {
    await page.goto(`${BASE}${url}`, { waitUntil: 'load', timeout: 60_000 }); // 첫 묶음은 만드는 데 오래 걸릴 수 있다
    await page.locator(id(testId)).first().waitFor({ timeout: 25_000 });
  };
  return { context, page, crashes, visit };
}

/** 로그인 안 한 사람 — 예시 화면 */
async function guest(browser) {
  const { context, crashes, visit } = await open(browser);
  await check('둘러보기: 홈', () => visit('/', 'couple-home-days'));
  await check('둘러보기: 캘린더', () => visit('/calendar', 'couple-calendar'));
  await check('둘러보기: 질문', () => visit('/question', 'couple-question-demo'));
  await check('둘러보기: 사진', () => visit('/photos', 'couple-photos-demo'));
  await check('둘러보기: 내 정보는 로그인 안내', () => visit('/my', 'guest-gate-login'));
  await check('초대 링크(옛 주소 포함)는 로그인 전에도 열림', () => visit('/space/NOPE99', 'couple-accept-login'));
  await check('둘러보기: 화면 오류 없음', () => { if (crashes.length > 0) throw new Error(crashes[0]); });
  await context.close();
}

/** 연결된 커플 */
async function couple(browser) {
  const { context, page, crashes, visit } = await open(browser);
  const signedIn = await check('로그인 → 둘의 홈', async () => {
    await visit('/auth/login', 'login-dev-email');
    await page.locator(id('login-dev-email')).pressSequentially('e2e-web-pro@synclink.test');
    await page.locator(id('login-dev-password')).pressSequentially(e2ePassword());
    await page.locator(id('login-dev-submit')).click();
    await page.locator(id('couple-home-days')).first().waitFor({ timeout: 40_000 });
  });
  // 로그인을 못 했으면 아래는 모두 같은 까닭으로 실패한다 → 건너뛴다
  for (const [name, url, testId] of !signedIn ? [] : [
    ['캘린더', '/calendar', 'couple-cal-grid'],
    ['일정 넣기', '/event/create', 'event-form'],
    ['질문', '/question', 'couple-question-card'],
    ['사진', '/photos', 'couple-photos-add'],
    ['내 정보', '/my', 'couple-my'],
    ['그리기', '/couple/draw', 'couple-draw-canvas'],
    ['위치', '/couple/location', 'couple-location-title'],
    ['Pro', '/subscription/paywall', 'paywall'],
    ['없는 주소는 홈으로', '/planner', 'couple-home-days'],
  ]) await check(name, () => visit(url, testId));
  await check('화면 오류 없음', () => { if (crashes.length > 0) throw new Error(crashes[0]); });
  await context.close();
}

const browser = await chromium.launch({ headless: process.env.HEADLESS === '1' });
try {
  // 두 묶음은 서로 다른 창이라 나란히 돌린다
  await Promise.all([guest(browser), couple(browser)]);
} finally {
  await browser.close();
}
const failed = results.filter((ok) => !ok).length;
console.log(`\n${results.length - failed}/${results.length} 통과`);
process.exit(failed > 0 ? 1 : 0);
