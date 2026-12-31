/** 첫 안내 시간표 계산 */
import { GUIDE_SCENES, heartLine, nextScene, phoneLine, pop, seg, track } from '@/lib/guideMotion';

describe('guideMotion', () => {
  it('마지막 장면 다음은 처음이다', () => {
    expect(GUIDE_SCENES.map((_, i) => nextScene(i, GUIDE_SCENES.length))).toEqual([1, 2, 3, 4, 0]);
  });

  it('멈춘 그림의 순간은 장면 길이 안에 있다', () => {
    for (const s of GUIDE_SCENES) {
      expect(s.still).toBeGreaterThan(0);
      expect(s.still).toBeLessThan(s.ms);
    }
  });

  it('seg 는 구간 밖에서 0 또는 1', () => {
    expect([seg(5, 10, 20), seg(15, 10, 20), seg(25, 10, 20)]).toEqual([0, 0.5, 1]);
  });

  it('pop 은 0 에서 시작해 살짝 넘쳤다가 1 로 끝난다', () => {
    expect(pop(100, 100)).toBeCloseTo(0);
    expect(pop(1000, 100)).toBe(1);
    const mid = Array.from({ length: 32 }, (_, i) => pop(100 + i * 10, 100));
    expect(Math.max(...mid)).toBeGreaterThan(1.02);
    expect(Math.min(...mid)).toBeGreaterThanOrEqual(-0.001);
  });

  it('track 은 정한 시각에 정한 값을 지나고 밖에서는 끝 값에 머문다', () => {
    const at = [100, 200, 200, 400];
    const v = [0, 10, 10, 50];
    expect([0, 100, 200, 300, 400, 900].map((t) => track(t, at, v, true))).toEqual([0, 0, 10, 30, 50, 50]);
  });

  it('손으로 그은 선은 비율이 0 에서 1 로 커지기만 한다', () => {
    for (const line of [phoneLine(34, 14, 232, 512, 40), heartLine(150, 236, 112)]) {
      expect(line.at[0]).toBe(0);
      expect(line.at[line.at.length - 1]).toBe(1);
      line.at.forEach((p, i) => { if (i > 0) expect(p).toBeGreaterThan(line.at[i - 1] ?? 0); });
      expect(line.d).not.toMatch(/NaN/);
    }
  });
});
