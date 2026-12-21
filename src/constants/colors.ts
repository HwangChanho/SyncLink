/**
 * 멤버 색 — 공간에 들어온 순서로 정하는 색(DB `space_members.color` 에 저장된다).
 * 화면 색은 여기가 아니라 constants/coupleTheme.ts(크레용)다.
 */

/**
 * Golden-ratio conjugate expressed in degrees (0.61803398875 × 360).
 *
 * Why this constant?
 *   Repeatedly adding the golden angle (≈137.508°) to a starting hue produces
 *   a sequence that maximally spreads around the colour wheel for arbitrary N.
 *   Unlike `(memberIndex / N) * 360`, we don't need to know N up front; unlike
 *   `memberIndex * 360 / 7`, we never collide for N ≤ ~hundreds because the
 *   irrational ratio guarantees the sequence never lands on a previous hue.
 *
 *   Reference: https://en.wikipedia.org/wiki/Golden_angle (Vogel's model).
 */
// Build-99 LEAD: "기본 색상 빨간색 말고 디바이스 테마에 어울리는 (잘 보이고
// 눈이 편한) 색". index 0 의 hue 가 0 (빨강) 이라 light/dark 모두 부담스러움.
// Indigo 계열 (hue 230) 부터 시작해 첫 owner 가 차분한 indigo, 다음 멤버는
// golden angle 분포로 자연 분산.
const HUE_OFFSET_DEG  = 230;
const GOLDEN_ANGLE_DEG = 137.508;

/**
 * HSL 채도.
 *
 * 2026-09-20 톤 개편으로 **65% → 55%**. 브랜드색을 같은 폭으로 낮췄는데
 * 멤버 색만 65% 로 남으면 그 색만 튀어 보인다.
 * 🔴 이미 만들어진 멤버 색은 `space_members.color` 에 hex 로 **저장돼 있어
 *    바뀌지 않는다** — 새로 배정되는 멤버부터 적용된다.
 */
const MEMBER_COLOR_SATURATION = 55;

/** Lightness in light mode — slightly darker for white-bg contrast. */
const MEMBER_COLOR_LIGHTNESS_LIGHT = 50;

/** Lightness in dark mode — slightly brighter for dark-bg contrast. */
const MEMBER_COLOR_LIGHTNESS_DARK = 60;

/**
 * Options accepted by `getMemberColor`.
 *
 * @property dark - When true, returns a brighter HSL lightness suited for
 *   dark backgrounds. Defaults to false (light theme).
 */
export interface GetMemberColorOptions {
  dark?: boolean;
}

/**
 * Deterministic per-member colour derived via golden-angle hue rotation.
 *
 * Algorithm (ADR-014):
 *   hue       = (memberIndex × 137.508°) mod 360
 *   sat       = 65 %
 *   lightness = 50 % (light) | 60 % (dark)
 *
 * Properties:
 *   - Stable: same `memberIndex` always returns the same colour string.
 *   - Collision-resistant for any practical group size (golden ratio is
 *     irrational, so no two indices map to the same hue within hundreds
 *     of members — versus the old `% 7` which collided at member #8).
 *   - Cheap: pure arithmetic, no allocation, no hash.
 *
 * The returned string is a valid CSS / React Native colour:
 *   `"hsl(137.508, 65%, 50%)"`.
 *
 * @param memberIndex - 0-based join order within the Space. Owner is 0.
 * @param opts        - Optional overrides ({ dark } toggles dark-mode lightness).
 * @returns CSS HSL colour string consumable by RN style props and DB columns.
 */
/**
 * HSL → #RRGGBB hex 변환. DB `space_members.color` CHECK 제약이
 * `^#[0-9A-Fa-f]{6}$` 만 허용해 hsl(...) 문자열은 거부됨 (Build 87 회귀).
 * h: [0, 360), s/l: [0, 100].
 */
function hslToHex(h: number, s: number, l: number): string {
  const sN = s / 100;
  const lN = l / 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = sN * Math.min(lN, 1 - lN);
  const f = (n: number) => {
    const c = lN - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
    return Math.round(c * 255).toString(16).padStart(2, '0');
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

export function getMemberColor(
  memberIndex: number,
  opts: GetMemberColorOptions = {},
): string {
  // Normalise: clamp to non-negative integer so callers can pass raw counts.
  const safeIndex = Number.isFinite(memberIndex) && memberIndex >= 0
    ? Math.floor(memberIndex)
    : 0;

  // Compute hue. `% 360` handles wraparound; result is in [0, 360).
  // Build-99 — HUE_OFFSET_DEG (230, indigo) 부터 시작. index 0 = indigo,
  // 1, 2... 는 golden angle 로 자연 분산.
  const hue = (HUE_OFFSET_DEG + safeIndex * GOLDEN_ANGLE_DEG) % 360;

  const lightness = opts.dark
    ? MEMBER_COLOR_LIGHTNESS_DARK
    : MEMBER_COLOR_LIGHTNESS_LIGHT;

  // DB CHECK 제약 (color_hex_format) 과 호환되는 hex 형식. RN 도 hex 정상
  // 렌더링하므로 화면 표현엔 영향 없음.
  return hslToHex(hue, MEMBER_COLOR_SATURATION, lightness);
}
