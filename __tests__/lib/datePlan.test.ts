/** 약속 잡기 — 보이는 순서와 시트의 처음 값 */
import { formatLocalDate } from '@/lib/coupleDays';
import { planDraft, sortPlans, type DatePlan } from '@/lib/datePlan';

const plan = (id: string, mine: boolean, status: DatePlan['status']): DatePlan => ({
  id, mine, status, title: id, startAt: new Date(), endAt: new Date(), allDay: true, reason: null,
});

it('답할 것 → 답이 온 것 → 기다리는 것 순서이고, 같은 것끼리는 받은 순서를 지킨다', () => {
  const list = [plan('기다림', true, 'pending'), plan('거절', true, 'declined'), plan('받음1', false, 'pending'), plan('좋대', true, 'accepted'), plan('받음2', false, 'pending')];
  expect(sortPlans(list).map((p) => p.id)).toEqual(['받음1', '받음2', '거절', '좋대', '기다림']);
});

it('고른 날 하루 종일로 시작하고, 지난 날이면 오늘로 바꾼다', () => {
  const now = new Date(2027, 0, 10, 15, 0);
  const next = planDraft('2027-01-20', '영화', now);
  expect([formatLocalDate(next.startAt), next.allDay, next.title]).toEqual(['2027-01-20', true, '영화']);
  expect(formatLocalDate(planDraft('2027-01-03', '', now).startAt)).toBe('2027-01-10');
});
