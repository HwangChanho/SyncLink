/** useColors — 언제나 크레용 색표 하나를 같은 참조로 돌려준다(LEAD 12-21 «밝은 종이 하나로» · «코랄 하나»). */
import { renderHook } from '@testing-library/react-native';
import { useColors } from '@/hooks/useColors';
import { CRAYON, CRAYON_PALETTE } from '@/constants/coupleTheme';

describe('useColors (2.0 크레용 고정)', () => {
  it('크레용 색표를 같은 참조로 돌려준다', () => {
    const { result, rerender } = renderHook(() => useColors());
    rerender({});
    expect(result.current).toBe(CRAYON_PALETTE);
  });

  it('바탕·글자·주 색·강조 색이 크레용 값이다', () => {
    const { result } = renderHook(() => useColors());
    expect(result.current.background).toBe(CRAYON.paper);
    expect(result.current.textPrimary).toBe(CRAYON.ink);
    expect(result.current.primary).toBe(CRAYON.coral);
    expect(result.current.accent).toBe(CRAYON.coral);   // 옛 민트가 남아 있던 자리
  });
});
