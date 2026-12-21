/**
 * useColors — 공용 부품이 쓰는 색표. 앱은 늘 크레용 밝은 종이 하나라 언제나 같은 값이다(LEAD 12-21).
 * 부르는 곳이 많아 훅 모양은 그대로 둔다. 같은 객체를 돌려주므로 memo 된 하위 부품이 다시 그려지지 않는다.
 */
import { CRAYON_PALETTE, type ThemePalette } from '@/constants/coupleTheme';

export type ColorTokens = ThemePalette;

/** @returns 크레용 색표 */
export function useColors(): ColorTokens {
  return CRAYON_PALETTE;
}
