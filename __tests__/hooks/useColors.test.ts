/**
 * __tests__/hooks/useColors.test.ts
 *
 * 2.0(LEAD 12-21 «밝은 종이 하나로» · «코랄 하나»): useColors 는 기기 다크 모드·저장된 강조색과
 * 무관하게 늘 크레용 색표(CRAYON_PALETTE)를 돌려준다.
 *   - 옛 시험(TASK-611: light/dark·accentHue 따라 바뀜)은 기능이 빠져 이 내용으로 바꿨다.
 *
 * 확인하는 것:
 *  1. 크레용 색표 그 자체(같은 객체 참조 — memo 하위 컴포넌트가 다시 그려지지 않게)
 *  2. appearanceStore 가 다크·다른 강조색이어도 결과가 그대로
 *  3. 바탕·글자·주 색이 시안 크레용 값
 */

// 실제 useColors 를 시험한다 — jest.setup.js 의 전역 mock 을 끈다.
jest.unmock('@/hooks/useColors');

import { renderHook } from '@testing-library/react-native';
import { useColors } from '@/hooks/useColors';
import { CRAYON, CRAYON_PALETTE } from '@/constants/coupleTheme';
import { useAppearanceStore } from '@/stores/appearanceStore';

describe('useColors (2.0 크레용 고정)', () => {
  it('크레용 색표를 같은 참조로 돌려준다', () => {
    const { result, rerender } = renderHook(() => useColors());
    const first = result.current;
    rerender({});
    expect(result.current).toBe(CRAYON_PALETTE);
    expect(result.current).toBe(first);
  });

  it('외관 저장소가 다크·다른 강조색이어도 그대로다', () => {
    useAppearanceStore.setState({ resolvedScheme: 'dark', accentHue: 20 });
    const { result } = renderHook(() => useColors());
    expect(result.current).toBe(CRAYON_PALETTE);
  });

  it('바탕·글자·주 색이 크레용 값이다', () => {
    const { result } = renderHook(() => useColors());
    expect(result.current.background).toBe(CRAYON.paper);
    expect(result.current.textPrimary).toBe(CRAYON.ink);
    expect(result.current.primary).toBe(CRAYON.coral);
  });
});
