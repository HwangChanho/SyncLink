/**
 * useColors — 현재 테마의 색상 토큰을 반환하는 훅.
 *
 * v1 (TASK-502): light/dark 정적 팔레트만 반환
 * v2 (TASK-5xx): accentHue + isDark 기반 동적 팔레트 반환 (buildPalette)
 *
 * 동작 원리:
 *  1. appearanceStore 에서 resolvedScheme(light/dark) 와 accentHue(0-360) 구독
 *  2. buildPalette(accentHue, isDark) 로 ColorTokens 생성
 *  3. accentHue = ACCENT_PRESETS.default(258, violet) 일 때 기존 팔레트와 시각적으로 동일
 *
 * 사용법:
 *  ```tsx
 *  const colors = useColors();
 *  <View style={{ backgroundColor: colors.background }} />
 *  ```
 *
 * Migration:
 *  기존 `import { light as colors } from '@/constants/colors'` 사용처는
 *  `useColors()` 로 교체하면 동적 테마 지원이 자동으로 활성화된다.
 *
 * TASK-502 (Sprint 5) → TASK-520 (Sprint 5 전체 테마 확장)
 *
 * v3 (2.0 커플 앱, LEAD 12-21): 다크 모드·강조색 고르기를 없애고 **크레용 밝은 종이 하나**로 고정.
 *   («밝은 종이 하나로»·«코랄 하나» 결정 — 시안이 모두 종이 질감이고 다크 시안이 없다.)
 *   그래서 이제 기기 설정·appearanceStore 와 무관하게 늘 CRAYON_PALETTE 를 돌려준다.
 *   옛 화면 118곳이 이 훅을 쓰므로 여기 한 곳만 바꿔 전부 크레용 색이 된다.
 */

import { CRAYON_PALETTE } from '@/constants/coupleTheme';
import type { ThemePalette } from '@/lib/themePalette';

/**
 * Color token set type.
 * ThemePalette 와 동일한 구조. 기존 컴포넌트의 `colors.background` 등
 * 접근 패턴이 그대로 동작한다.
 *
 * 순환 참조 방지를 위해 ReturnType<typeof buildPalette> 대신
 * ThemePalette 직접 참조.
 */
export type ColorTokens = ThemePalette;

/**
 * 앱 전체 색상 토큰(크레용 밝은 종이)을 반환한다.
 *
 * - 늘 같은 객체 참조(모듈 상수)라 memo 된 하위 컴포넌트가 불필요하게 다시 그려지지 않는다.
 * - 훅 모양은 유지한다: 호출하는 곳 118개를 건드리지 않기 위해서.
 *
 * @returns ColorTokens — 컴포넌트에서 바로 사용 가능한 색상 토큰 객체
 */
export function useColors(): ColorTokens {
  return CRAYON_PALETTE;
}
