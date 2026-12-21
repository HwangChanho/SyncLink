/**
 * 우리하루 아이콘 원본(SVG) — 모든 아이콘·로고 에셋의 단일 소스.
 *
 * 🔑 왜 PNG 가 아니라 SVG 코드가 원본인가:
 *   예전 로고는 PNG 만 남아 있어서, 웹 로고를 만들 때 PNG 에서 타일을 도려내는
 *   누끼 로직(밝기·flood fill)이 따로 필요했다. 원본이 벡터면 "배경 있음/없음",
 *   "여백 넓힘(Android 적응형)" 을 그리기 단계에서 바로 고를 수 있어 그런 후처리가 없다.
 *
 * 디자인: 「③ 하트 봉인 편지」(2026-12-20 LEAD 선택, 커플 앱 2.0) — 크림 종이 바탕 위
 *   잉크 외곽선 편지 + 코랄 하트 봉인. 얼굴·캐릭터 없음(LEAD 지시).
 *   시안 원본: docs/design/couple-2.0/sets.js 의 ICONS[2](144×144 좌표) — 여기서는 그 좌표를
 *   그대로 쓰고 1024 로 키운다(MARK_SCALE). 손그림 흔들림(rough)·종이 결(paper)도 시안 필터를
 *   1024 좌표에 맞게 환산했다.
 *   (이전 디자인 「C. 웃는 달력」(09-23)은 git 기록 7d63aaa 에 있다.)
 *
 * 사용처: scripts/brand/build-icons.mjs(앱 아이콘·스플래시·파비콘·랜딩 로고).
 */

/** 브랜드 색 — 앱 안 크레용 색(src/constants/coupleTheme.ts CRAYON)과 같은 값이어야 한다. */
export const ICON_COLORS = {
  /** 크림 종이 바탕 = CRAYON.paper. Android 적응형 배경·스플래시 배경(app.json)도 이 값 */
  paper: '#FBF4E8',
  /** 편지 몸통 = CRAYON.envelope */
  envelope: '#FFF6E3',
  /** 잉크 외곽선 = CRAYON.ink */
  ink: '#3E3631',
  /** 하트 봉인 = CRAYON.coral */
  coral: '#EE8577',
};

/** 시안 좌표(144) → 아이콘 좌표(1024) 배율 */
const MARK_SCALE = 1024 / 144;

/**
 * 편지 마크만 그린 SVG 조각(배경 없음). 1024 좌표계.
 *
 * 흔들림 필터를 1024 좌표(바깥 g)에 거는 이유: 축소된 안쪽 좌표에 걸면 Chrome 이 필터를
 * 작은 해상도로 그린 뒤 키워서 선이 흐려질 수 있다. 그래서 필터 값을 배율만큼 환산해 바깥에 건다.
 *   - 시안: baseFrequency 0.04 · 변위 3 (144 좌표) → 여기: 0.04 / 배율 · 3 × 배율
 * @returns {string} SVG 조각(<defs> 포함)
 */
export function markSvg() {
  const c = ICON_COLORS;
  const freq = (0.04 / MARK_SCALE).toFixed(5);
  const disp = (3 * MARK_SCALE).toFixed(2);
  return `
  <defs>
    <!-- 손그림 흔들림: 선을 살짝 흔들어 크레용 외곽선처럼(시안 #rough 와 같은 seed) -->
    <filter id="rough" x="-10%" y="-10%" width="120%" height="120%">
      <feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="2" seed="7"/>
      <feDisplacementMap in="SourceGraphic" scale="${disp}"/>
    </filter>
  </defs>
  <g filter="url(#rough)">
    <g transform="scale(${MARK_SCALE})">
      <!-- 편지 몸통 -->
      <rect x="26" y="44" width="92" height="64" rx="10" fill="${c.envelope}" stroke="${c.ink}" stroke-width="5"/>
      <!-- 덮개 접힌 선(V) -->
      <path d="M28 48 L72 82 L116 48" fill="none" stroke="${c.ink}" stroke-width="5" stroke-linejoin="round"/>
      <!-- 하트 봉인 -->
      <path d="M72 100 C56 89 56 77 63 74 C68 72 72 75 72 79 C72 75 76 72 81 74 C88 77 88 89 72 100Z" fill="${c.coral}"/>
    </g>
  </g>`;
}

/**
 * 종이 바탕(단색 + 아주 옅은 결). 시안 --bgimg 의 잡음 필터를 아이콘 크기에 맞게 옮긴 것.
 * 결은 큰 크기(스토어 1024)에서만 살짝 보이고 홈 화면 크기에서는 단색처럼 보인다.
 * @returns {string} SVG 조각
 */
function paperSvg() {
  const c = ICON_COLORS;
  return `
  <defs>
    <filter id="paper" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.18" numOctaves="3" stitchTiles="stitch"/>
      <!-- 잡음을 갈색 잉크 10% 로만 남긴다(시안 값 그대로) -->
      <feColorMatrix values="0 0 0 0 0.45  0 0 0 0 0.36  0 0 0 0 0.28  0 0 0 0.10 0"/>
    </filter>
  </defs>
  <rect width="1024" height="1024" fill="${c.paper}"/>
  <rect width="1024" height="1024" filter="url(#paper)"/>`;
}

/**
 * 완성 SVG 문서를 만든다.
 * @param {object} [opts]
 * @param {'paper'|'flat'|'none'} [opts.background='paper'] 배경 종류
 *   - paper: 종이 결 있는 크림 — 앱 아이콘(iOS·스토어·위젯)
 *   - flat: 단색 크림(필요 시)
 *   - none: 투명 — 웹 로고·파비콘·Android 적응형 전경
 * @param {number} [opts.scale=1] 마크 축소 비율(중심 기준). Android 적응형은 바깥 1/3 이
 *   잘리므로 0.72 정도로 줄여 안전영역(지름 66%) 안에 넣는다.
 * @returns {string} 1024×1024 SVG 문서 문자열
 */
export function iconSvg({ background = 'paper', scale = 1 } = {}) {
  const c = ICON_COLORS;
  const bg =
    background === 'paper'
      ? paperSvg()
      : background === 'flat'
        ? `<rect width="1024" height="1024" fill="${c.paper}"/>`
        : '';
  // 중심(512,512) 기준 축소: translate → scale → 원점 복귀
  const t = scale === 1 ? '' : `transform="translate(512 512) scale(${scale}) translate(-512 -512)"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024">
    ${bg}<g ${t}>${markSvg()}</g></svg>`;
}

/**
 * Android 알림 아이콘 — 같은 편지를 흰 실루엣 하나로.
 * Android 는 이 그림의 «투명한가 아닌가»만 쓰고 색은 시스템이 칠한다. 그래서 덮개 선과 하트는
 * 색이 아니라 구멍으로 파서 24dp 에서도 편지로 보이게 한다(손그림 흔들림은 작은 크기에서 뭉개져 뺀다).
 * @returns {string} 1024×1024 투명 SVG 문서
 */
export function notificationSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="1024" height="1024">
    <mask id="cut">
      <rect width="96" height="96" fill="#fff"/>
      <path d="M10 26 L48 54 L86 26" fill="none" stroke="#000" stroke-width="6" stroke-linejoin="round"/>
      <path d="M48 76 C31 64 31 50 39 47 C44 45 48 48 48 52 C48 48 52 45 57 47 C65 50 65 64 48 76Z" fill="#000"/>
    </mask>
    <rect x="8" y="17" width="80" height="62" rx="10" fill="#fff" mask="url(#cut)"/></svg>`;
}
