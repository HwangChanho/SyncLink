/**
 * lib/coupleDemo 시험 — 둘러보기 예시 값이 날짜가 바뀌어도 시안 숫자(312일째)를 유지하는지.
 */
import { daysTogether } from '@/lib/coupleDays';
import { DEMO_DAY_COUNT, DEMO_QUESTION_STATE, demoPhotoDates, demoStartedOn } from '@/lib/coupleDemo';
import { pickQuestionView } from '@/lib/coupleQuestionDay';

describe('coupleDemo', () => {
  it.each([new Date(2026, 11, 21, 23, 59), new Date(2027, 2, 1, 0, 1), new Date(2028, 1, 29, 12)])(
    '어느 날이든 예시 사귄 날은 %s 기준 312일째',
    (now) => {
      expect(daysTogether(demoStartedOn(now), now)).toBe(DEMO_DAY_COUNT);
    },
  );

  it('사진 날짜는 최신순·오늘보다 앞', () => {
    const now = new Date(2026, 11, 21);
    const dates = demoPhotoDates(now, 6);
    expect(dates).toHaveLength(6);
    expect([...dates].sort().reverse()).toEqual(dates);
    expect(dates[0]! < '2026-12-21').toBe(true);
  });

  it('예시 질문 = 상대 차례(콕 가능)', () => {
    expect(pickQuestionView(DEMO_QUESTION_STATE, new Date(2026, 11, 21))).toEqual({ kind: 'waiting', questionId: 12 });
    expect(DEMO_QUESTION_STATE.nudgeBlock).toBeNull();
  });
});
