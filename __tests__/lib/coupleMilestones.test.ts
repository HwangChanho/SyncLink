/**
 * lib/coupleMilestones 시험 — 둘의 홈 «다음 기념일»(100일 단위 + 주년 + 직접 넣은 기념일 중 가장 가까운 것).
 * 날짜는 손으로 센 값과 대조한다(사귄 날 = 1일).
 */
import { milestonesInMonth, nextMilestone, upcomingMilestones } from '@/lib/coupleMilestones';

/** 2026-12-21 오후(지역) — 시각이 섞여도 달력 날짜로 센다 */
const today = new Date(2026, 11, 21, 15, 30);

describe('nextMilestone — 100일 단위·주년', () => {
  it('주년이 더 가까우면 주년(2/11 시작 → 1주년 2027-02-11 까지 52일)', () => {
    const m = nextMilestone('2026-02-11', [], today);
    expect(m).toMatchObject({ kind: 'years', n: 1, date: '2027-02-11', daysLeft: 52 });
    // 지난 기준점 = 사귄 날, 313일 지남 / 365일
    expect(m?.progress).toBeCloseTo(313 / 365, 5);
  });

  it('100일 단위가 더 가까우면 100일(12/1 시작 → 오늘 21일째 → 100일 = 2027-03-10)', () => {
    const m = nextMilestone('2026-12-01', [], today);
    expect(m).toMatchObject({ kind: 'days', n: 100, date: '2027-03-10', daysLeft: 79 });
    // 첫 100일의 기준점은 1일째 → (21-1)/99
    expect(m?.progress).toBeCloseTo(20 / 99, 5);
  });

  it('오늘이 100일이면 오늘(남은 날 0·막대 가득)', () => {
    const start = new Date(2026, 11, 21 - 99);
    const key = `${start.getFullYear()}-${String(start.getMonth() + 1).padStart(2, '0')}-${String(start.getDate()).padStart(2, '0')}`;
    expect(nextMilestone(key, [], today)).toMatchObject({ kind: 'days', n: 100, date: '2026-12-21', daysLeft: 0, progress: 1 });
  });

  it('오늘이 주년이면 오늘', () => {
    expect(nextMilestone('2024-12-21', [], today)).toMatchObject({ kind: 'years', n: 2, date: '2026-12-21', daysLeft: 0, progress: 1 });
  });

  it('100일을 지나면 다음 200일(101일째 → 200일)', () => {
    const m = nextMilestone('2026-09-12', [], today); // 9/12 → 12/21 = 100일 지남 → 101일째
    expect(m).toMatchObject({ kind: 'days', n: 200, daysLeft: 99 });
    expect(m?.progress).toBeCloseTo(1 / 100, 5);
  });

  it('2월 29일 시작 → 윤년이 아닌 해의 주년은 2월 28일', () => {
    const m = nextMilestone('2024-02-29', [], new Date(2025, 0, 10));
    expect(m).toMatchObject({ kind: 'years', n: 1, date: '2025-02-28' });
  });

  it('사귄 날이 미래(잘못 넣음)거나 없으면 100일·주년 후보 없음', () => {
    expect(nextMilestone('2027-01-01', [], today)).toBeNull();
    expect(nextMilestone(null, [], today)).toBeNull();
  });
});

describe('nextMilestone — 직접 넣은 기념일', () => {
  it('매년 기념일이 더 가까우면 그것(12/25 → 4일)', () => {
    const m = nextMilestone('2026-02-11', [{ title: '첫 데이트', date: '2025-12-25', repeatYearly: true }], today);
    expect(m).toMatchObject({ kind: 'custom', title: '첫 데이트', date: '2026-12-25', daysLeft: 4 });
    expect(m?.progress).toBeCloseTo(361 / 365, 5);
  });

  it('올해 날짜가 지났으면 내년', () => {
    const m = nextMilestone(null, [{ title: '생일', date: '1998-03-02', repeatYearly: true }], today);
    expect(m).toMatchObject({ date: '2027-03-02', daysLeft: 71 });
  });

  it('한 번뿐인 기념일: 지난 것은 빼고, 앞으로 올 것은 막대 없이', () => {
    expect(nextMilestone(null, [{ title: '지난 여행', date: '2026-12-01', repeatYearly: false }], today)).toBeNull();
    expect(nextMilestone(null, [{ title: '여행', date: '2026-12-30', repeatYearly: false }], today))
      .toMatchObject({ kind: 'custom', title: '여행', daysLeft: 9, progress: null });
  });

  it('같은 날이면 주년이 먼저', () => {
    const m = nextMilestone('2024-12-21', [{ title: '사귄 날', date: '2024-12-21', repeatYearly: true }], today);
    expect(m).toMatchObject({ kind: 'years', n: 2 });
  });

  it('형식이 틀린 날짜는 건너뛴다', () => {
    expect(nextMilestone(null, [{ title: '깨짐', date: '2026-13-40', repeatYearly: true }], today)).toBeNull();
  });
});

describe('저절로 세는 기념일 고르기', () => {
  const now = new Date(2026, 11, 25);
  it('끈 것은 목록에도 달력에도 나오지 않는다', () => {
    const kinds = (auto: { days: boolean; years: boolean }) => upcomingMilestones('2026-02-11', [], now, auto).map((m) => m.kind);
    expect(kinds({ days: true, years: true }).sort()).toEqual(['days', 'years']);
    expect(kinds({ days: false, years: true })).toEqual(['years']);
    expect(kinds({ days: false, years: false })).toEqual([]);
    // 2027년 2월 = 1주년(11일)만, 3월 = 400일(17일)만
    expect(Object.keys(milestonesInMonth('2026-02-11', [], 2027, 1, { days: true, years: false }))).toEqual([]);
    expect(Object.keys(milestonesInMonth('2026-02-11', [], 2027, 2, { days: false, years: true }))).toEqual([]);
    expect(Object.keys(milestonesInMonth('2026-02-11', [], 2027, 2, { days: true, years: false }))).toHaveLength(1);
  });
});
