#!/usr/bin/env node
/**
 * capture — 스토어 그림에 넣을 앱 화면을 로컬 개발 웹에서 네 언어로 찍는다(2.0).
 *
 *   node scripts/store-screenshots/capture.mjs [phone|tablet] [언어…]     예) … tablet ko en   (안 적으면 phone · 네 언어)
 *   결과: scripts/store-screenshots/shots/<phone|tablet>/<언어>/<화면>.png
 *
 * 미리: 개발 웹이 떠 있어야 한다(EXPO_PUBLIC_APP_ENV=development EXPO_PUBLIC_DEV_LOGIN=1 npx expo start --web --port 8082).
 *       `EXPO_PUBLIC_DEV_LOGIN=1` 이 없으면 «개발자 로그인» 칸이 숨어 위치·그리기 화면을 못 연다(12-22 부터 기본은 숨김).
 * 주소는 CAPTURE_BASE 로 바꿀 수 있다.
 *
 * - 홈·질문·캘린더·사진 = 로그인 안 한 «예시» 화면(이름·그림이 이미 채워져 있다). «예시» 표시와 로그인 버튼만 가린다.
 * - 위치·그리기 = 시험 계정으로 연 진짜 화면. 서버가 준 이름·위치만 견본으로 바꿔 끼우고, 서버에 쓰는 요청은 막는다.
 * - 태블릿 = 720×960(3:4 · 아래 탭 배치). 웹은 본문이 720 까지만 넓어져 그보다 크면 양옆에 웹 전용 여백이 생긴다.
 *   폭 1024 부터는 앱도 웹도 옆 메뉴로 바뀐다(12-21 iPad 시뮬 13형에서 확인).
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { e2ePassword } from '../lib/e2e-credentials.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const { chromium } = createRequire(`${path.resolve(HERE, '../..')}/`)('playwright');
const BASE = process.env.CAPTURE_BASE ?? 'http://localhost:8082';
const ARGS = process.argv.slice(2);
/** 찍을 기기 크기(pt)와 배율 — 휴대폰 1284×2778 · 태블릿 2048×2732 */
const DEVICES = { phone: { width: 428, height: 926, scale: 3 }, tablet: { width: 720, height: 960, scale: 2048 / 720 } };
const DEVICE = ARGS[0] in DEVICES ? ARGS.shift() : 'phone';
const LANGS = ARGS.length > 0 ? ARGS : ['ko', 'en', 'ja', 'zh'];

/** 예시 커플 이름(src/locales 의 demo_me · demo_partner 와 같다)과 휴대폰 언어 */
const PEOPLE = {
  ko: { locale: 'ko-KR', me: '지우', partner: '도윤' },
  en: { locale: 'en-US', me: 'Jamie', partner: 'Alex' },
  ja: { locale: 'ja-JP', me: 'ゆい', partner: 'はると' },
  zh: { locale: 'zh-CN', me: '小雨', partner: '阿哲' },
};

/** 예시 화면 — ready 가 보이면 찍는다 */
const GUEST = [
  { name: 'home', url: '/', ready: 'couple-home-location' },
  { name: 'question', url: '/question', ready: 'couple-question-demo' },
  { name: 'calendar', url: '/calendar', ready: 'couple-calendar' },
  { name: 'photos', url: '/photos', ready: 'couple-photos-demo' },
];

/** 그리기 화면에 그을 선 — 0~1000 자리. color 는 색 단추 번호, width 는 굵기 단추 번호 */
const STROKES = [
  { color: 1, width: 2, d: heart(420, 480, 14) },
  { color: 2, width: 2, d: heart(660, 600, 10) },
  { color: 3, width: 1, d: star(200, 220) },
  { color: 3, width: 1, d: star(800, 250) },
  { color: 3, width: 1, d: star(240, 800) },
];
/** 하트 한 획(곡선 식을 점으로) */
function heart(cx, cy, s) {
  return Array.from({ length: 41 }, (_, i) => {
    const a = (i / 40) * Math.PI * 2;
    return [cx + s * 16 * Math.sin(a) ** 3, cy - s * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a))];
  });
}
/** 별 한 획 */
function star(cx, cy) {
  return Array.from({ length: 6 }, (_, i) => [cx + 105 * Math.sin((i * 4 * Math.PI) / 5), cy - 105 * Math.cos((i * 4 * Math.PI) / 5)]);
}

const id = (name) => `[data-testid="${name}"]`;

/** «예시» 표시와 로그인으로 이끄는 버튼을 가린다 */
async function hideDemoParts(page) {
  await page.addStyleTag({ content: `${['couple-demo-badge', 'couple-demo-start', 'couple-photos-demo-cta', 'couple-question-demo-cta', 'couple-calendar-demo-cta'].map(id).join(',')} { display: none !important }` });
  await page.evaluate(() => {
    // 버튼을 감싼 여백까지 접는다
    const start = document.querySelector('[data-testid="couple-demo-start"]');
    if (start) start.parentElement.style.display = 'none';
    const words = ['예시', 'Example', '例', '示例']; // auth.guest.demo_badge
    for (const el of document.querySelectorAll('div')) {
      if (el.childElementCount === 0 && words.includes(el.textContent.trim())) el.parentElement.style.display = 'none';
    }
  });
}

async function shoot(page, lang, name) {
  // 개발 서버가 띄우는 표시(⚡ 등)는 앱 바깥(#root 밖)에 붙는다
  await page.addStyleTag({ content: 'body > div:not(#root) { display: none !important }' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1200); // 들어오는 움직임·그림이 자리 잡을 시간
  const dir = path.join(HERE, 'shots', DEVICE, lang);
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, `${name}.png`) });
  console.log(`✓ ${lang}/${name}`);
}

/** 언어를 정해 둔 새 창 */
async function open(browser, lang) {
  const { scale, ...viewport } = DEVICES[DEVICE];
  const context = await browser.newContext({
    viewport, deviceScaleFactor: scale, locale: PEOPLE[lang].locale, timezoneId: 'Asia/Seoul', hasTouch: false,
  });
  await context.addInitScript((l) => localStorage.setItem('@synclink/language', l), lang);
  return context;
}

async function guestScreens(browser, lang) {
  const context = await open(browser, lang);
  const page = await context.newPage();
  for (const screen of GUEST) {
    await page.goto(`${BASE}${screen.url}`, { waitUntil: 'load' });
    await page.locator(id(screen.ready)).first().waitFor({ timeout: 40_000 });
    await hideDemoParts(page);
    await shoot(page, lang, screen.name);
  }
  await context.close();
}

async function signedInScreens(browser, lang) {
  const { me, partner } = PEOPLE[lang];
  const context = await open(browser, lang);
  const page = await context.newPage();
  /** 둘의 공간 id — 홈이 위치를 읽을 때 주소에 실려 온다 */
  let space;
  // 서버에 쓰는 것은 막는다(언어 저장·실시간 그림 보내기 등)
  await page.route('**/functions/v1/**', (route) => route.abort());
  await page.route('**/rest/v1/**', async (route) => {
    const request = route.request();
    const isRead = request.method() === 'GET' || request.method() === 'HEAD' || request.method() === 'OPTIONS';
    if (!isRead && !request.url().includes('/rpc/')) return route.fulfill({ status: 204, body: '' });
    // 시험 계정이 옛 그룹 공간에 들어 있어 뜨는 «그룹 공간은 이제 없어요» 안내를 막는다
    if (request.url().includes('spaces.type=eq.group')) return route.fulfill({ json: [] });
    if (request.method() === 'GET' && request.url().includes('/couple_locations')) {
      const mine = await myId(page);
      space ??= new URL(request.url()).searchParams.get('space_id')?.replace('eq.', '');
      return route.fulfill({ json: [
        { user_id: mine, space_id: space, lat: 37.558, lng: 126.92, located_at: new Date(Date.now() - 60_000).toISOString() },
        { user_id: 'partner', space_id: space, lat: 37.54, lng: 126.948, located_at: new Date(Date.now() - 180_000).toISOString() },
      ] });
    }
    const response = await route.fetch();
    const body = (await response.text()).replaceAll('Web Pro', me).replaceAll('Web Free', partner);
    return route.fulfill({ response, body });
  });

  await page.goto(`${BASE}/auth/login`, { waitUntil: 'load' });
  await page.locator(id('login-dev-email')).waitFor({ timeout: 40_000 });
  await page.locator(id('login-dev-email')).pressSequentially('e2e-web-pro@synclink.test');
  await page.locator(id('login-dev-password')).pressSequentially(e2ePassword());
  await page.locator(id('login-dev-submit')).click();
  await page.locator(id('couple-home-photos')).first().waitFor({ timeout: 40_000 });

  // 이 «휴대폰»에서 켠 것처럼(웹은 원래 보기만 된다) — locationShare 의 DeviceShare
  await page.evaluate(([id, partnerName]) => localStorage.setItem('@uriharu/location-share/v2', JSON.stringify({ [id]: { partnerName, digest: true, pausedUntil: null, sentAt: 0 } })), [space, partner]);
  await page.goto(`${BASE}/couple/location`, { waitUntil: 'load' });
  await page.locator(id('couple-location-title')).waitFor({ timeout: 40_000 });
  await shoot(page, lang, 'location');

  await page.goto(`${BASE}/couple/draw`, { waitUntil: 'load' });
  await page.locator(id('couple-draw-canvas')).waitFor({ timeout: 40_000 });
  const box = await page.locator(id('couple-draw-canvas')).boundingBox();
  for (const s of STROKES) {
    await page.locator(id(`couple-draw-color-${s.color}`)).click();
    await page.locator(id(`couple-draw-width-${s.width}`)).click();
    const at = ([x, y]) => [box.x + (x / 1000) * box.width, box.y + (y / 1000) * box.height];
    await page.mouse.move(...at(s.d[0]));
    await page.mouse.down();
    for (const p of s.d.slice(1)) await page.mouse.move(...at(p), { steps: 3 });
    await page.mouse.up();
  }
  await shoot(page, lang, 'draw');
  await context.close();
}

/** 로그인한 시험 계정의 id — 저장된 세션에서 읽는다 */
const myId = (page) => page.evaluate(() => {
  for (const value of Object.values(localStorage)) {
    try { const user = JSON.parse(value)?.user?.id; if (user) return user; } catch { /* 세션이 아닌 값 */ }
  }
  return '';
});

const browser = await chromium.launch();
try {
  for (const lang of LANGS) {
    // 한 언어의 두 묶음은 서로 상관없으니 나란히 찍는다
    await Promise.all([guestScreens(browser, lang), signedInScreens(browser, lang)]);
  }
} finally {
  await browser.close();
}
