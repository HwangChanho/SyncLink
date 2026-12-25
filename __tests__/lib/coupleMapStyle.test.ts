/**
 * coupleMapStyle — 지도 스타일이 MapLibre 규격에 맞는지 공식 검사기로 확인한다.
 * 식을 손으로 조립하므로 타입이 오타를 못 잡고, 틀리면 휴대폰에서 지도가 통째로 비어 보인다.
 */
import { validateStyleMin } from '@maplibre/maplibre-gl-style-spec';
import { coupleMapStyle } from '@/lib/coupleMapStyle';

describe('coupleMapStyle', () => {
  it.each(['ko', 'en', 'ja', 'zh'])('%s 스타일은 규격 오류가 없고 그 언어 지명을 먼저 쓴다', (language) => {
    const style = coupleMapStyle(language);
    expect(validateStyleMin(style as never).map((e) => e.message)).toEqual([]);
    expect(JSON.stringify(style.layers.find((l) => l.id === 'hood'))).toContain(`["coalesce",["get","name:${language}"]`);
  });
});
