/**
 * demo-photos — 둘러보기(예시) 화면의 «사진» 여섯 장을 크레용 그림으로 만든다(앱 · 스토어 그림 · 랜딩이 같이 쓴다).
 *
 * 실제 사진을 쓰지 않는 까닭: 누구의 얼굴도 저작권도 없는 그림이라야 스토어에 그대로 올릴 수 있다.
 * 사람·동물 캐릭터는 그리지 않는다(LEAD 원칙).
 *
 * 사용: node scripts/brand/demo-photos.mjs   → assets/demo/photo-1..6.jpg (480×480)
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(REPO, 'assets/demo');
const { chromium } = createRequire(`${REPO}/`)('playwright');

/** 앱의 크레용 색(src/constants/coupleTheme.ts CRAYON)과 그 친척들 */
const C = {
  ink: '#3E3631', coral: '#EF8677', coralSoft: '#F8B9AE', butter: '#F5D06B', cream: '#FFF3D6', sky: '#92C0E0',
  skyDeep: '#6FA6CC', leaf: '#9CC08A', leafDeep: '#7FA870', night: '#4A5878', paper: '#FBF4E8', brown: '#B98A62', pink: '#F6C7CF',
};
/** 잉크 선 */
const line = (d, w = 7, color = C.ink) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const heart = (x, y, s, fill) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 9 C-14 -3 -9 -15 0 -7 C9 -15 14 -3 0 9 Z" fill="${fill}"/>`;

/** 장면 — 400×400 자리에 그린다. 최신 사진부터(홈에는 앞의 두 장이 보인다) */
const SCENES = [
  // 1. 노을 바다
  `<rect width="400" height="400" fill="${C.coralSoft}"/>
   <path d="M0 96 C90 78 210 116 400 88 V0 H0 Z" fill="${C.coral}" opacity=".55"/>
   <circle cx="236" cy="214" r="66" fill="${C.butter}"/>
   <path d="M0 220 C80 210 150 230 220 220 C300 210 350 228 400 218 V400 H0 Z" fill="${C.sky}"/>
   <path d="M0 330 C110 304 230 352 400 316 V400 H0 Z" fill="${C.cream}"/>
   ${line('M178 252 C196 246 214 258 232 252 C250 246 268 258 292 252', 8, C.butter)}${line('M204 282 C220 276 240 288 264 281', 8, C.butter)}
   ${line('M46 266 C64 258 82 272 100 265', 6, C.cream)}${line('M316 288 C332 281 350 294 368 287', 6, C.cream)}
   ${line('M84 150 C94 138 104 140 110 152 C118 140 130 140 138 150', 6)}${line('M142 112 C150 103 157 105 161 113 C167 105 175 105 181 111', 5)}`,
  // 2. 카페 — 잔 두 개
  `<rect width="400" height="400" fill="${C.cream}"/>
   <path d="M0 250 C120 240 280 262 400 246 V400 H0 Z" fill="${C.brown}"/>
   <rect x="222" y="34" width="130" height="150" rx="8" fill="${C.sky}"/>${line('M222 34 H352 V184 H222 Z')}${line('M287 36 V182 M224 108 H350', 6)}
   <path d="M62 196 H176 C176 262 160 292 120 292 C78 292 62 262 62 196 Z" fill="${C.coral}"/>${line('M62 196 H176 C176 262 160 292 120 292 C78 292 62 262 62 196 Z')}${line('M176 212 C206 208 206 256 168 256')}
   <path d="M214 222 H322 C322 284 308 314 268 314 C230 314 214 284 214 222 Z" fill="${C.butter}"/>${line('M214 222 H322 C322 284 308 314 268 314 C230 314 214 284 214 222 Z')}${line('M322 238 C352 234 352 280 314 280')}
   ${heart(119, 242, 1.5, C.paper)}${heart(268, 266, 1.4, C.paper)}
   ${line('M100 172 C92 158 108 148 100 132 M136 172 C128 158 144 148 136 132', 6, C.brown)}`,
  // 3. 꽃다발
  `<rect width="400" height="400" fill="${C.sky}"/><circle cx="330" cy="70" r="120" fill="#FFFFFF" opacity=".28"/>
   <path d="M118 208 L286 200 L222 372 L186 372 Z" fill="${C.cream}"/>${line('M118 208 L186 372 L222 372 L286 200')}
   ${line('M160 200 L198 330 M204 180 L204 330 M250 196 L210 330', 6, C.leafDeep)}
   ${[[132, 168, C.coral], [206, 122, C.butter], [276, 162, C.pink], [168, 214, C.pink], [240, 216, C.coral]].map(([x, y, f]) =>
    [0, 72, 144, 216, 288].map((a) => `<ellipse cx="${x}" cy="${y - 25}" rx="18" ry="25" fill="${f}" stroke="${C.ink}" stroke-width="5" transform="rotate(${a} ${x} ${y})"/>`).join('') + `<circle cx="${x}" cy="${y}" r="13" fill="${C.cream}" stroke="${C.ink}" stroke-width="5"/>`).join('')}
   <path d="M170 300 C186 286 222 288 238 298 L232 322 C214 312 194 312 176 322 Z" fill="${C.coral}"/>${line('M170 300 C186 286 222 288 238 298 L232 322 C214 312 194 312 176 322 Z', 6)}`,
  // 4. 캠핑의 밤
  `<rect width="400" height="400" fill="${C.night}"/>
   <path d="M0 262 C60 206 110 236 160 218 C230 190 310 236 400 206 V400 H0 Z" fill="#3B4763"/><path d="M0 304 C120 290 260 316 400 298 V400 H0 Z" fill="${C.leafDeep}"/>
   <path d="M306 52 C270 60 262 108 294 128 C256 134 232 96 250 66 C262 46 288 42 306 52 Z" fill="${C.butter}"/>
   ${[[62, 70], [128, 120], [190, 58], [348, 158], [40, 168], [214, 146]].map(([x, y]) => line(`M${x - 8} ${y} H${x + 8} M${x} ${y - 8} V${y + 8}`, 5, C.cream)).join('')}
   <path d="M84 330 L186 184 L288 330 Z" fill="${C.coral}"/><path d="M150 330 L186 184 L222 330 Z" fill="${C.butter}"/>${line('M84 330 L186 184 L288 330 Z')}${line('M150 330 L186 186 L222 330')}
   <path d="M326 340 C312 318 330 310 330 288 C350 304 358 324 344 340 Z" fill="${C.butter}"/>${line('M310 348 L362 336 M312 336 L360 350', 7)}`,
  // 5. 기념일 케이크
  `<rect width="400" height="400" fill="${C.pink}"/>
   ${[[50, 60, C.butter], [330, 54, C.sky], [92, 130, C.coral], [354, 150, C.butter], [40, 210, C.sky], [306, 108, C.coral]].map(([x, y, f]) => `<circle cx="${x}" cy="${y}" r="9" fill="${f}"/>`).join('')}
   <ellipse cx="200" cy="334" rx="150" ry="24" fill="${C.cream}"/>${line('M50 334 C50 366 350 366 350 334 C350 304 50 304 50 334 Z')}
   <path d="M88 222 H312 V322 C250 344 150 344 88 322 Z" fill="${C.cream}"/>${line('M88 222 V322 C150 344 250 344 312 322 V222')}
   <path d="M88 222 C88 196 312 196 312 222 C312 262 284 262 280 240 C272 280 240 276 236 246 C228 286 190 282 186 248 C178 282 142 276 138 242 C130 266 90 262 88 222 Z" fill="${C.coral}"/>${line('M88 222 C88 196 312 196 312 222 C312 262 284 262 280 240 C272 280 240 276 236 246 C228 286 190 282 186 248 C178 282 142 276 138 242 C130 266 90 262 88 222 Z')}
   ${[150, 200, 250].map((x) => `<rect x="${x - 7}" y="146" width="14" height="60" rx="4" fill="${C.sky}"/>${line(`M${x - 7} 206 V146 H${x + 7} V206`, 5)}<path d="M${x} 140 C${x - 14} 126 ${x - 2} 116 ${x} 104 C${x + 6} 116 ${x + 14} 126 ${x} 140 Z" fill="${C.butter}"/>`).join('')}
   ${heart(200, 300, 1.8, C.coral)}`,
  // 6. 비 오는 날 — 우산
  `<rect width="400" height="400" fill="#C9DCE6"/><path d="M0 332 C130 318 260 344 400 326 V400 H0 Z" fill="${C.skyDeep}" opacity=".6"/>
   ${[[60, 60], [130, 34], [220, 50], [320, 36], [366, 110], [36, 150], [356, 220], [48, 252], [318, 284], [96, 306]].map(([x, y]) => line(`M${x} ${y} L${x - 10} ${y + 26}`, 6, C.skyDeep)).join('')}
   ${line('M200 96 V318 C200 350 160 350 158 320', 10)}
   <path d="M62 212 C70 116 140 82 200 82 C262 82 332 118 340 212 C316 190 290 190 272 212 C250 190 222 190 200 212 C180 190 152 190 130 212 C112 190 86 190 62 212 Z" fill="${C.butter}"/>
   <path d="M130 212 C132 150 164 96 200 82 C238 96 268 150 272 212 C250 190 222 190 200 212 C180 190 152 190 130 212 Z" fill="${C.coral}"/>
   ${line('M62 212 C70 116 140 82 200 82 C262 82 332 118 340 212 C316 190 290 190 272 212 C250 190 222 190 200 212 C180 190 152 190 130 212 C112 190 86 190 62 212 Z')}${line('M130 210 C132 150 164 96 200 82 C238 96 268 150 272 210', 6)}${line('M200 82 V64', 8)}`,
];

/** 크레용 결 — 가장자리를 살짝 흔들고(turbulence) 종이 알갱이를 얹는다 */
const page = (scene, i) => `<!doctype html><style>*{margin:0}svg{display:block}</style>
<svg width="480" height="480" viewBox="0 0 400 400" xmlns="http://www.w3.org/2000/svg">
  <filter id="wobble" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="3" seed="${i + 3}"/><feDisplacementMap in="SourceGraphic" scale="9"/></filter>
  <filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".75" numOctaves="2" seed="${i + 9}"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 .98  0 0 0 0 .92  0 0 0 -2.4 1.55"/></filter>
  <g transform="translate(-8 -8) scale(1.04)"><g filter="url(#wobble)">${scene}</g></g>
  <rect width="400" height="400" filter="url(#grain)" opacity=".38"/>
</svg>`;

mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: 480, height: 480 } });
for (const [i, scene] of SCENES.entries()) {
  await tab.setContent(page(scene, i));
  await tab.screenshot({ path: path.join(OUT, `photo-${i + 1}.jpg`), type: 'jpeg', quality: 78 });
}
await browser.close();
console.log(`✅ ${SCENES.length}장 → ${OUT}`);
