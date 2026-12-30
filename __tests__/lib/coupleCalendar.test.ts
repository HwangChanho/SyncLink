/**
 * 둘의 캘린더 계산 — 달력 칸(monthWeeks·shiftMonth)과 한 달 기념일(milestonesInMonth).
 * 세는 법은 둘의 홈 «다음 기념일»과 같아야 한다(사귄 날 = 1일).
 */
import { gridWeeks, monthWeeks, shiftMonth } from '@/lib/coupleCalendar';
import { milestonesInMonth } from '@/lib/coupleMilestones';

describe('monthWeeks', () => {
  it('2026년 12월: 1일이 화요일 → 앞 2칸 비움, 5주, 마지막 주는 31일에서 끝', () => {
    const weeks = monthWeeks(2026, 11);
    expect(weeks).toHaveLength(5);
    expect(weeks[0]).toEqual([null, null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
    expect(weeks[4]).toEqual(['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31']);
  });

  it('2026년 2월: 일요일 시작 28일 → 빈칸 없이 정확히 4주', () => {
    const weeks = monthWeeks(2026, 1);
    expect(weeks).toHaveLength(4);
    expect(weeks.every((w) => w.length === 7 && w.every((c) => c != null))).toBe(true);
  });
});

describe('gridWeeks', () => {
  it('빈칸을 앞뒤 달 날짜로 채운다 — 해를 넘어도, 주의 수는 그대로', () => {
    const weeks = gridWeeks(2026, 11);
    expect(weeks).toHaveLength(5);
    expect(weeks[0]).toEqual(['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05']);
    expect(weeks[4]?.slice(4)).toEqual(['2026-12-31', '2027-01-01', '2027-01-02']);
  });

  it('딱 떨어지는 달은 앞뒤 달이 안 보인다', () => {
    expect(gridWeeks(2026, 1)).toEqual(monthWeeks(2026, 1));
  });
});

describe('shiftMonth', () => {
  it('해를 넘는다', () => {
    expect(shiftMonth(2026, 11, 1)).toEqual({ year: 2027, month0: 0 });
    expect(shiftMonth(2026, 0, -1)).toEqual({ year: 2025, month0: 11 });
  });
});

describe('milestonesInMonth', () => {
  it('2/11 시작 → 2027년 2월에 1주년(2/11)', () => {
    expect(milestonesInMonth('2026-02-11', [], 2027, 1)['2027-02-11']).toEqual({ kind: 'years', n: 1, title: null });
  });

  it('2/11 시작 → 2026년 12월 7일이 300일(홈의 «314일째» 12/21 과 같은 셈)', () => {
    const marks = milestonesInMonth('2026-02-11', [], 2026, 11);
    expect(marks['2026-12-07']).toEqual({ kind: 'days', n: 300, title: null });
    expect(Object.keys(marks)).toEqual(['2026-12-07']);
  });

  it('12/1 시작 → 100일 = 2027-03-10 · 사귄 날 자체는 표시 안 함', () => {
    expect(milestonesInMonth('2026-12-01', [], 2027, 2)['2027-03-10']).toEqual({ kind: 'days', n: 100, title: null });
    expect(milestonesInMonth('2026-12-01', [], 2026, 11)).toEqual({});
  });

  it('같은 날이면 주년이 100일 단위·직접 넣은 것보다 앞선다', () => {
    // 2024-03-01 시작 → 2025-03-01 = 1주년이자 366일째(윤년) → 주년만, 직접 넣은 것도 가려진다
    const marks = milestonesInMonth('2024-03-01', [{ title: '첫 여행', date: '2024-03-01', repeatYearly: true }], 2025, 2);
    expect(marks['2025-03-01']).toEqual({ kind: 'years', n: 1, title: null });
  });

  it('직접 넣은 기념일: 매년은 해마다, 한 번뿐은 그해만, 처음 날짜 전 해엔 없음', () => {
    const items = [
      { title: '처음 만난 날', date: '2025-05-20', repeatYearly: true },
      { title: '이사', date: '2026-05-03', repeatYearly: false },
    ];
    expect(milestonesInMonth(null, items, 2026, 4)).toEqual({
      '2026-05-20': { kind: 'custom', n: 0, title: '처음 만난 날' },
      '2026-05-03': { kind: 'custom', n: 0, title: '이사' },
    });
    expect(milestonesInMonth(null, items, 2027, 4)).toEqual({ '2027-05-20': { kind: 'custom', n: 0, title: '처음 만난 날' } });
    expect(milestonesInMonth(null, items, 2024, 4)).toEqual({});
  });

  it('2/29 시작 → 윤년 아닌 해의 주년은 2/28', () => {
    expect(milestonesInMonth('2024-02-29', [], 2025, 1)['2025-02-28']).toEqual({ kind: 'years', n: 1, title: null });
  });
});
