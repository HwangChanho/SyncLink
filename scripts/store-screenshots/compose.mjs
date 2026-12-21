#!/usr/bin/env node
/**
 * compose — 앱 화면(capture.mjs)을 크레용 종이에 붙여 스토어 그림을 만든다(2.0).
 *
 *   node scripts/store-screenshots/compose.mjs [판…] [--lang ko,en]
 *     판: iphone65 · ipad129 · playphone · playtablet · feature(Play 배너) · landing(웹 /get 그림과 링크 공유 카드)
 *         안 적으면 iphone65 playphone feature landing
 *     언어: 안 적으면 ko en ja zh (landing 은 한국어 한 벌뿐)
 *
 *   결과: out/<판>/<언어>/NN_<이름>.png · images/store/feature-graphic[-<언어>].png · public/get/{og,wordmark}.png · shot-N.jpg
 *
 * 글은 그림마다 한마디만(LEAD 12-20 «글은 적게 그림은 많게»). 앱 안 설명 글은 넣지 않는다.
 * 색 = 앱의 크레용 색(src/constants/coupleTheme.ts) · 제목 글꼴 = 앱과 같은 손글씨.
 * 일본어·중국어 제목은 앱에 든 글꼴(질문에 나온 글자만 담음)로는 모자라 원본이 필요하다 → 환경 변수 QUESTION_FONT_DIR
 * (scripts/build-question-fonts.mjs 에 주는 폴더와 같다). 없으면 macOS 둥근 글꼴로 대신한다.
 */
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '../..');
const { chromium } = createRequire(`${REPO}/`)('playwright');

const C = { paper: '#FBF4E8', card: '#FFFDF8', ink: '#3E3631', inkSub: '#6F655D', coral: '#EE8577', butter: '#F6D36B', sky: '#93C1E0', highlight: '#F9DC86' };

/** 판 크기 — 스토어가 요구하는 px 그대로. shots = 화면을 찍어 둔 폴더 · device = 휴대폰 그림 폭 · top = 휴대폰이 시작하는 높이 */
const PROFILES = {
  iphone65: { w: 1284, h: 2778, shots: 'phone', title: 138, titleTop: 170, device: 1010, top: 660 },
  playphone: { w: 1080, h: 1920, shots: 'phone', title: 104, titleTop: 110, device: 760, top: 470 },
  ipad129: { w: 2048, h: 2732, shots: 'tablet', title: 160, titleTop: 170, device: 1468, top: 700 },
  playtablet: { w: 1600, h: 2560, shots: 'tablet', title: 136, titleTop: 160, device: 1400, top: 620 },
};

/** 그림 순서 — 우리만의 것(그림 → 상대 화면)을 홈 바로 뒤에. tint = 종이 색 */
const FRAMES = [
  { name: 'home', tint: '#FBE9CF', doodles: ['heart', 'spark'], title: { ko: '오늘, 우리\n312일째', en: 'Day 312\nof us', ja: '今日で、ふたり\n312日目', zh: '今天是我们的\n第312天' } },
  { name: 'draw', tint: '#FAD9D1', doodles: ['spark', 'heart'], title: { ko: '그리면 바로\n상대 화면에', en: 'Draw it here,\nthey see it there', ja: '描いたらすぐ\n相手の画面に', zh: '画一笔\nTA马上看到' } },
  { name: 'question', tint: '#FBE8B4', doodles: ['heart', 'dots'], title: { ko: '둘 다 답해야\n열리는 편지', en: 'It opens when\nyou both answer', ja: 'ふたりが答えると\nひらく手紙', zh: '两个人都回答\n信才会打开' } },
  { name: 'location', tint: '#D3E6F2', doodles: ['dots', 'heart'], title: { ko: '지금 우리 사이\n3.2km', en: 'Right now,\n3.2 km apart', ja: 'いま、ふたりの\n距離は3.2km', zh: '此刻我们\n相距3.2km' } },
  { name: 'photos', tint: '#FAD9D1', doodles: ['spark', 'dots'], title: { ko: '우리 사진만\n모이는 곳', en: 'Just\nour photos', ja: 'ふたりの写真\nだけの場所', zh: '只放\n我们的照片' } },
  { name: 'calendar', tint: '#DCE9CF', doodles: ['heart', 'spark'], title: { ko: '둘이 쓰는\n달력 한 장', en: 'One calendar\nfor two', ja: 'ふたりで使う\nカレンダー', zh: '两个人的\n一本日历' } },
];

/** 배너·공유 카드의 한마디 */
const TAGLINE = { ko: '둘만의 하루', en: 'Our day, just the two of us', ja: 'ふたりだけの一日', zh: '只属于两个人的一天' };

const dataUri = (file) => `data:image/${file.endsWith('.jpg') ? 'jpeg' : 'png'};base64,${readFileSync(file).toString('base64')}`;
const face = (family, file) => `@font-face{font-family:${family};src:url(data:font/ttf;base64,${readFileSync(file).toString('base64')})}`;

/** 언어별 제목 글꼴 */
function fonts(lang) {
  const base = face('Title', path.join(REPO, 'assets/fonts/Gaegu-Bold.ttf')) + face('Body', path.join(REPO, 'assets/fonts/NanumSquareRoundB.ttf'));
  const original = { ja: '@expo-google-fonts/yomogi/400Regular/Yomogi_400Regular.ttf', zh: '@expo-google-fonts/zcool-kuaile/400Regular/ZCOOLKuaiLe_400Regular.ttf' }[lang];
  const file = original && process.env.QUESTION_FONT_DIR && path.join(process.env.QUESTION_FONT_DIR, 'node_modules', original);
  if (!original) return { css: base, title: 'Title' };
  if (file && existsSync(file)) return { css: base + face('Local', file), title: 'Local' };
  console.warn(`! ${lang}: QUESTION_FONT_DIR 에 원본 글꼴이 없어 시스템 글꼴로 그립니다`);
  return { css: base, title: lang === 'ja' ? '"Hiragino Maru Gothic ProN"' : '"PingFang SC"' };
}

/** 요모기(일본어)는 획이 가늘어 다른 언어와 무게가 안 맞는다 → 같은 색 테두리로 살짝 굵게 */
const thicken = (lang, size) => (lang === 'ja' ? `-webkit-text-stroke:${size * 0.03}px currentColor` : '');

/** 손으로 그은 듯 흔들리는 가장자리(크레용) */
const WOBBLE = '<svg width="0" height="0" style="position:absolute"><filter id="w" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".012" numOctaves="3" seed="4"/><feDisplacementMap in="SourceGraphic" scale="9"/></filter></svg>';
/** 작은 낙서 — 100×100 자리 */
const DOODLE = {
  heart: `<path d="M50 84 C12 56 14 22 36 22 C46 22 50 32 50 38 C50 32 54 22 64 22 C86 22 88 56 50 84 Z" fill="${C.coral}"/>`,
  spark: `<path d="M50 12 V38 M50 62 V88 M12 50 H38 M62 50 H88 M26 26 L38 38 M62 62 L74 74 M74 26 L62 38 M38 62 L26 74" stroke="${C.butter}" stroke-width="9" stroke-linecap="round"/>`,
  dots: `<g fill="${C.sky}"><circle cx="26" cy="34" r="12"/><circle cx="64" cy="24" r="9"/><circle cx="56" cy="66" r="14"/></g>`,
};
const doodle = (kind, size, style) => `<svg viewBox="0 0 100 100" width="${size}" height="${size}" fill="none" style="position:absolute;filter:url(#w);${style}">${DOODLE[kind]}</svg>`;

/** 기기 위쪽 시각·배터리 — 웹에서 찍은 화면에는 없어서 그려 넣는다. height = 줄 높이(pt) */
const statusBar = (u, height) => `<div style="height:${height * u}px;display:flex;align-items:flex-end;justify-content:space-between;padding:0 ${30 * u}px ${6 * u}px;font:700 ${16 * u}px Body;color:${C.ink}">
  <span>9:41</span><svg width="${27 * u}" height="${13 * u}" viewBox="0 0 27 13"><rect x=".9" y=".9" width="22" height="11.2" rx="3.4" fill="none" stroke="${C.ink}" stroke-width="1.6"/><rect x="3.2" y="3.2" width="17.4" height="6.6" rx="1.6" fill="${C.ink}"/><path d="M25 4.4 V8.6" stroke="${C.ink}" stroke-width="1.8" stroke-linecap="round"/></svg></div>`;

function frameHtml(p, frame, lang, font, shot) {
  // 태블릿은 화면이 720pt 폭이고 모서리가 덜 둥글다 — device·top 은 아래 탭까지 딱 보이게 맞춘 값
  const tablet = p.shots === 'tablet';
  const u = p.device / (tablet ? 720 : 428);
  const border = Math.round(p.device * 0.011);
  const radius = Math.round(p.device * (tablet ? 0.045 : 0.115));
  // 글자가 넓은 언어(영·일)는 조금 줄인다
  const size = Math.round(p.title * ({ ko: 1, en: 0.88, ja: 0.8, zh: 0.92 }[lang]));
  // 위치 화면은 지도가 맨 위까지 차므로 시각 줄도 지도 색 위에
  const barColor = frame.name === 'location' ? '#F2EADC' : C.paper;
  return `<!doctype html><meta charset="utf-8"><style>${font.css}
  *{margin:0;box-sizing:border-box} body{width:${p.w}px;height:${p.h}px;overflow:hidden;position:relative;background:${frame.tint};color:${C.ink}}
  h1{position:absolute;top:${p.titleTop}px;left:0;right:0;text-align:center;white-space:pre-line;font:${size}px/1.22 ${font.title};z-index:2;${thicken(lang, size)}}
  .phone{position:absolute;top:${p.top}px;left:${(p.w - p.device) / 2}px;width:${p.device}px;height:${p.h}px}
  .screen{position:absolute;inset:0;border-radius:${radius}px ${radius}px 0 0;overflow:hidden;background:${barColor}}
  .screen img{display:block;width:100%}
  .edge{position:absolute;inset:-${border / 2}px -${border / 2}px 0;border:${border}px solid ${C.ink};border-radius:${radius + border / 2}px ${radius + border / 2}px 0 0;filter:url(#w)}
  </style>${WOBBLE}
  ${doodle(frame.doodles[0], p.w * 0.12, `left:${p.w * 0.045}px;top:${p.titleTop * 0.72}px;transform:rotate(-14deg)`)}
  ${doodle(frame.doodles[1], p.w * 0.1, `right:${p.w * 0.05}px;top:${p.titleTop + size * 1.75}px;transform:rotate(12deg)`)}
  <h1>${frame.title[lang]}</h1>
  <div class="phone"><div class="screen">${statusBar(u, tablet ? 36 : 46)}<img src="${dataUri(shot)}"></div><div class="edge"></div></div>`;
}

/** 가로 배너(Play 1024×500 · 링크 카드 1200×630) — 이름과 홈·그림 두 장 */
function bannerHtml(w, h, lang, font) {
  const shots = path.join(HERE, 'shots/phone', lang);
  const u = h / 500;
  const card = (name, x, y, tilt) => `<div style="position:absolute;left:${x * u}px;top:${y * u}px;width:${250 * u}px;height:${540 * u}px;transform:rotate(${tilt}deg)">
    <div style="position:absolute;inset:0;border-radius:${28 * u}px;overflow:hidden;background:${C.paper};padding-top:${12 * u}px"><img src="${dataUri(path.join(shots, `${name}.png`))}" style="width:100%"></div>
    <div style="position:absolute;inset:0;border:${4 * u}px solid ${C.ink};border-radius:${28 * u}px;filter:url(#w)"></div></div>`;
  const right = w / u - 560;
  return `<!doctype html><meta charset="utf-8"><style>${font.css}*{margin:0;box-sizing:border-box}
  body{width:${w}px;height:${h}px;overflow:hidden;position:relative;background:#FBE3CF;color:${C.ink}}
  .name{position:absolute;left:${64 * u}px;top:${218 * u}px;font:${84 * u}px/1 Title}
  .tag{position:absolute;left:${68 * u}px;top:${318 * u}px;font:${(lang === 'en' ? 27 : 36) * u}px/1.2 ${font.title};color:${C.inkSub};${thicken(lang, 36 * u)}}</style>${WOBBLE}
  <img src="${dataUri(path.join(REPO, 'images/UriharuLogo_mono.png'))}" style="position:absolute;left:${52 * u}px;top:${68 * u}px;width:${150 * u}px">
  ${doodle('heart', 46 * u, `left:${(right - 78) * u}px;top:${70 * u}px;transform:rotate(14deg)`)}
  ${doodle('spark', 44 * u, `left:${(right - 66) * u}px;top:${404 * u}px`)}
  ${card('home', right, 54, -5)}${card('draw', right + 268, 92, 5)}
  <div class="name">우리하루</div><div class="tag">${TAGLINE[lang]}</div>`;
}

const args = process.argv.slice(2);
const langAt = args.indexOf('--lang');
const langs = langAt >= 0 ? args.splice(langAt, 2)[1].split(',') : ['ko', 'en', 'ja', 'zh'];
const targets = args.length > 0 ? args : ['iphone65', 'playphone', 'feature', 'landing'];

const browser = await chromium.launch();
const page = await browser.newPage();
/** 그림 한 장을 그려 저장한다 */
async function render(html, width, height, out) {
  await page.setViewportSize({ width, height });
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  mkdirSync(path.dirname(out), { recursive: true });
  await page.screenshot({ path: out });
  console.log(`✓ ${path.relative(REPO, out)}`);
}
/** 웹 /get 에 쓰는 것 — 링크 카드 · 손글씨 이름 · 그림 여섯 장(반으로 줄인 JPG) */
async function landing(font) {
  const out = (name) => path.join(REPO, 'public/get', name);
  await render(bannerHtml(1200, 630, 'ko', font), 1200, 630, out('og.png'));
  await page.setViewportSize({ width: 620, height: 200 });
  await page.setContent(`<style>${font.css}*{margin:0}body{font:150px/200px Title;color:${C.ink};text-align:center}</style>우리하루`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: out('wordmark.png'), omitBackground: true });
  const p = PROFILES.playphone;
  const half = await browser.newPage({ viewport: { width: p.w, height: p.h }, deviceScaleFactor: 0.5 });
  for (const [i, frame] of FRAMES.entries()) {
    await half.setContent(frameHtml(p, frame, 'ko', font, path.join(HERE, 'shots/phone/ko', `${frame.name}.png`)), { waitUntil: 'load' });
    await half.evaluate(() => document.fonts.ready);
    await half.screenshot({ path: out(`shot-${i + 1}.jpg`), type: 'jpeg', quality: 82 });
  }
  await half.close();
  console.log('✓ public/get');
}
for (const lang of langs) {
  const font = fonts(lang);
  for (const target of targets) {
    if (target === 'feature') {
      await render(bannerHtml(1024, 500, lang, font), 1024, 500, path.join(REPO, `images/store/feature-graphic${lang === 'ko' ? '' : `-${lang}`}.png`));
    } else if (target === 'landing') {
      if (lang === 'ko') await landing(font);
    } else {
      const p = PROFILES[target];
      if (!p) throw new Error(`모르는 판: ${target}`);
      for (const [i, frame] of FRAMES.entries()) {
        const shot = path.join(HERE, 'shots', p.shots, lang, `${frame.name}.png`);
        if (!existsSync(shot)) { console.warn(`! 화면 없음: ${path.relative(REPO, shot)}`); continue; }
        await render(frameHtml(p, frame, lang, font, shot), p.w, p.h, path.join(HERE, 'out', target, lang, `${String(i + 1).padStart(2, '0')}_${frame.name}.png`));
      }
    }
  }
}
await browser.close();
