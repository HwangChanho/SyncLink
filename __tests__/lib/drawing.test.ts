/** 손글씨 계산 — 줄여도 모양이 남고, 지우개는 닿은 획만, 서버 한도 안에 들어가는지 */
import { DRAW_COLORS, DRAW_WIDTHS, drawingSvg, eraseAt, isOverLimit, simplifyPoints, strokePath, type Stroke } from '@/lib/drawing';

const line: Stroke = { c: 0, w: 0, p: [100, 100, 500, 100] };
const dot: Stroke = { c: 1, w: 2, p: [800, 800] };

describe('simplifyPoints', () => {
  it('곧은 선은 두 끝만 남기고, 꺾인 자리는 남긴다', () => {
    const straight = Array.from({ length: 50 }, (_, i) => [i * 10, 0]).flat();
    expect(simplifyPoints(straight)).toEqual([0, 0, 490, 0]);
    expect(simplifyPoints([0, 0, 50, 0.4, 100, 0, 100, 50, 100, 100])).toEqual([0, 0, 100, 0, 100, 100]);
  });

  it('동그라미를 줄여도 어긋남이 허용치 안이다', () => {
    const circle = Array.from({ length: 400 }, (_, i) => {
      const a = (i / 399) * Math.PI * 2;
      return [500 + 300 * Math.cos(a), 500 + 300 * Math.sin(a)];
    }).flat();
    const small = simplifyPoints(circle);
    expect(small.length).toBeLessThan(circle.length / 5);
    for (let i = 0; i < small.length; i += 2) {
      expect(Math.abs(Math.hypot(small[i]! - 500, small[i + 1]! - 500) - 300)).toBeLessThan(1.5);
    }
  });

  it('점 하나(톡 찍기)도 그대로 남는다', () => {
    expect(simplifyPoints([10.4, 20.6])).toEqual([10, 21]);
    expect(strokePath([10, 21])).toBe('M10 21h0.1');
  });
});

describe('eraseAt', () => {
  it('선 가운데를 스쳐도(점이 없는 자리) 그 획이 빠지고 다른 획은 남는다', () => {
    expect(eraseAt([line, dot], 300, 120, 28)).toEqual([dot]);
    expect(eraseAt([line, dot], 805, 805, 28)).toEqual([line]);
  });

  it('아무것도 닿지 않으면 받은 배열을 그대로 돌려준다(다시 그리지 않게)', () => {
    const strokes = [line, dot];
    expect(eraseAt(strokes, 300, 400, 28)).toBe(strokes);
  });
});

describe('저장 크기', () => {
  /** 획 n 개, 획마다 좌표 m 개 */
  const paper = (n: number, m: number): Stroke[] => Array.from({ length: n }, () => ({ c: 4, w: 2, p: new Array<number>(m).fill(999) }));

  it('서버가 거절하는 크기는 앱이 먼저 막는다(운영 DB 의 pg_column_size 실측값)', () => {
    expect(isOverLimit(paper(500, 40))).toBe(true);    // 268,008 바이트 > 200,000
    expect(isOverLimit(paper(500, 20))).toBe(false);   // 148,008
    expect(isOverLimit(paper(200, 40))).toBe(false);   // 107,208
  });

  it('획 수도 서버 한도(600)보다 먼저 막는다', () => {
    expect(isOverLimit(paper(500, 2))).toBe(false);
    expect(isOverLimit(paper(501, 2))).toBe(true);
  });

  it('모르는 색·굵기 번호(나중 버전이 보낸 그림)도 그려진다', () => {
    const svg = drawingSvg([{ c: 99, w: 99, p: [0, 0, 10, 10] }]);
    expect(svg).toContain(`stroke="${DRAW_COLORS[0]}"`);
    expect(svg).toContain(`stroke-width="${DRAW_WIDTHS[1]}"`);
  });
});
