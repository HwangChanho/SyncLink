/** 기념일 기기 알림 고르기 — 언제 몇 개, 지난 것은 빼기, 상대별 이름 */
import { planMilestoneReminders } from '@/lib/milestoneReminders';

/** 2026-12-24 12:00(기기 시간) */
const NOW = new Date(2026, 11, 24, 12);
const one = (startedOn: string | null, anniversaries: { title: string; date: string; repeatYearly: boolean }[] = [], spaceId = 'a') => ({ spaceId, startedOn, anniversaries });

describe('planMilestoneReminders', () => {
  it('기념일마다 7일 전과 그날 아침 9시, 가까운 순', () => {
    const plan = planMilestoneReminders([one(null, [{ title: '여행', date: '2027-01-10', repeatYearly: false }])], NOW);
    expect(plan.map((r) => [r.before, r.at])).toEqual([
      [7, new Date(2027, 0, 3, 9)],
      [0, new Date(2027, 0, 10, 9)],
    ]);
  });

  it('이미 지난 시각은 빼고, 오늘 9시가 지났으면 오늘 것도 뺀다', () => {
    const plan = planMilestoneReminders([one(null, [
      { title: '오늘', date: '2026-12-24', repeatYearly: false },
      { title: '사흘 뒤', date: '2026-12-27', repeatYearly: false },
      { title: '지난 것', date: '2026-01-01', repeatYearly: false },
    ])], NOW);
    expect(plan.map((r) => [r.milestone.title, r.before])).toEqual([['사흘 뒤', 0]]);
  });

  it('사귄 날이 있으면 다음 100일 단위와 다음 주년이 모두 들어간다', () => {
    const plan = planMilestoneReminders([one('2026-02-11')], NOW);
    expect(new Set(plan.map((r) => r.milestone.kind))).toEqual(new Set(['days', 'years']));
  });

  it('상대·기념일이 다르면 이름이 다르고, 다시 계산하면 같은 이름이다', () => {
    const couples = [one('2026-02-11'), one('2026-02-11', [], 'b')];
    const ids = planMilestoneReminders(couples, NOW).map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(planMilestoneReminders(couples, new Date(2026, 11, 24, 13)).map((r) => r.id)).toEqual(ids);
  });

  it('상대가 많아도 30개까지만(iOS 상한 64를 일정 알림과 나눠 쓴다)', () => {
    const many = Array.from({ length: 50 }, (_, i) => one('2026-02-11', [], `s${i}`));
    expect(planMilestoneReminders(many, NOW)).toHaveLength(30);
  });
});

it('직접 넣은 것은 고른 때에만 알리고, 다 끄면 알리지 않는다', () => {
  const plan = (remindDays: number[]) => planMilestoneReminders([{ spaceId: 'a', startedOn: null, anniversaries: [{ id: 'x', title: '시험', date: '2027-01-10', repeatYearly: false, remindDays }] }], NOW)
    .map((r) => [r.before, r.at.getDate()]);
  expect(plan([0, 1, 3])).toEqual([[3, 7], [1, 9], [0, 10]]);
  expect(plan([])).toEqual([]);
});
