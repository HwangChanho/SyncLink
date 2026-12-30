/** 디데이(110) — 매달 반복 · 지난 날 세기 · 홈에 고정 · 위젯 */
import { ALL_AUTO, countedUp, ddayText, homeMilestone, milestonesInMonth, nextMilestone } from '@/lib/coupleMilestones';
import type { CoupleSummary } from '@/services/coupleService';
import { buildWidgetCouple, readWidgetCouple } from '@/lib/widgetCouple';

const today = new Date(2026, 11, 30, 21);
const day = (id: string, date: string, more = {}) => ({ id, title: id, date, repeatYearly: false, ...more });
const monthly = (date: string) => day('월세', date, { repeatMonthly: true });

it('매달: 이번 달 → 지났으면 다음 달(해를 넘겨도), 짧은 달은 마지막 날, 첫 회 전이면 처음 날', () => {
  const next = (date: string, now = today) => nextMilestone(null, [monthly(date)], now)?.date;
  expect(next('2026-03-30')).toBe('2026-12-30');
  expect(next('2026-03-05')).toBe('2027-01-05');
  expect(next('2026-03-31', new Date(2027, 1, 3))).toBe('2027-02-28');
  expect(next('2027-05-10')).toBe('2027-05-10');
  expect(nextMilestone(null, [monthly('2026-03-05')], today)?.progress).toBeCloseTo(25 / 31, 5);
});

it('달력: 매달은 처음 날짜 뒤의 모든 달에', () => {
  const keys = (y: number, m: number) => Object.keys(milestonesInMonth(null, [monthly('2026-10-31')], y, m));
  expect(keys(2026, 8)).toEqual([]);
  expect(keys(2026, 9)).toEqual(['2026-10-31']);
  expect(keys(2027, 1)).toEqual(['2027-02-28']);
});

it('지난 한 번뿐인 날은 D+N, 앞으로 올 날·반복은 세지 않는다', () => {
  expect(countedUp(day('여행', '2026-12-29'), today)?.daysLeft).toBe(-1);
  expect(countedUp(day('여행', '2026-12-30'), today)).toBeNull();
  expect(countedUp(monthly('2026-01-01'), today)).toBeNull();
  expect([12, 0, -120].map(ddayText)).toEqual(['D-12', 'D-DAY', 'D+120']);
});

describe('홈에 고정', () => {
  const list = [day('시험', '2027-01-02'), day('여행', '2027-03-01'), day('첫만남', '2026-09-01')];
  const pick = (pin: string | null, now = today, auto = ALL_AUTO) => homeMilestone('2026-02-11', list, now, auto, pin);
  it('고정한 것이 가까운 것보다 먼저 — 지난 날도', () => {
    expect(pick(null)?.title).toBe('시험');
    expect(pick('여행')?.title).toBe('여행');
    expect(pick('years')).toMatchObject({ kind: 'years', n: 1 });
    expect(pick('첫만남')).toMatchObject({ title: '첫만남', daysLeft: -120 });
  });
  it('오늘이 그날인 것이 있으면 그것이 먼저', () => {
    expect(pick('여행', new Date(2027, 0, 2))).toMatchObject({ title: '시험', daysLeft: 0 });
  });
  it('지워졌거나 꺼 둔 것이면 가까운 것', () => {
    expect(pick('없음')?.title).toBe('시험');
    expect(pick('years', today, { days: true, years: false })?.title).toBe('시험');
  });
  it('위젯: 고정한 것 다음에 가까운 것, 지난 날 고정은 가까운 것으로', () => {
    const couple = { spaceId: 's', startedOn: null, partner: null } as unknown as CoupleSummary;
    const t = ((_: string, v?: { label?: string }) => v?.label ?? '') as never;
    const dates = (pin: string | null) => buildWidgetCouple(couple, '나', list, null, t, today, ALL_AUTO, pin).milestones.map((m) => m.date);
    expect(dates(null)).toEqual(['2027-01-02', '2027-03-01']);
    // 고정한 것이 맨 앞, 그 전의 기념일도 빠지지 않는다
    expect(dates('여행')).toEqual(['2027-03-01', '2027-01-02']);
    expect(dates('첫만남')).toEqual(['2027-01-02', '2027-03-01']);
  });
  it('위젯: 고정한 것보다 오늘인 것이 먼저, 그날이 지나면 다시 고정한 것', () => {
    const couple = { spaceId: 's', startedOn: null, partner: null } as unknown as CoupleSummary;
    const t = ((k: string, v?: { label?: string }) => `${k}:${v?.label ?? ''}`) as never;
    const on = (made: Date, seen: Date) => readWidgetCouple(buildWidgetCouple(couple, '나', list, null, t, made, ALL_AUTO, '여행'), seen);
    expect(on(today, today).milestone).toMatch(/여행 D-/);
    expect(on(today, new Date(2027, 0, 2))).toMatchObject({ milestone: 'couple.h_today_is:시험', party: true });
    expect(on(new Date(2027, 0, 2), new Date(2027, 0, 3)).milestone).toMatch(/여행 D-/);
  });
});
