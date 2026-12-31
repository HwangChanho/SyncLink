/**
 * datePlan — «약속 잡기»(109)의 판정만. 서버 호출은 datePlanService.
 */
import { formatLocalDate } from './coupleDays';
import { newDraft, type EventDraft } from './eventDraft';

/** 안 되는 이유 길이 상한 — 109 의 check 와 같은 값 */
export const REASON_MAX = 200;

export interface DatePlan {
  id: string;
  /** 내가 청했나 */
  mine: boolean;
  title: string;
  startAt: Date;
  endAt: Date;
  allDay: boolean;
  /** pending 답을 기다림 · accepted 좋대요(일정이 됨) · declined 안 된대요 */
  status: 'pending' | 'accepted' | 'declined';
  /** 안 되는 이유 — 안 적었으면 null */
  reason: string | null;
}

/** 화면 순서: 내가 답할 것 → 답이 온 것 → 답을 기다리는 것. 같은 것끼리는 서버 순서(가까운 날부터) */
export function sortPlans<T extends Pick<DatePlan, 'status' | 'mine'>>(plans: readonly T[]): T[] {
  const rank = (p: T) => (p.status !== 'pending' ? 1 : p.mine ? 2 : 0);
  return [...plans].sort((a, b) => rank(a) - rank(b));
}

/**
 * 약속 시트의 처음 값 — 고른 날 하루 종일. 지난 날을 골라 뒀으면 오늘.
 * @param dayKey - 고른 날 'YYYY-MM-DD'
 * @param title  - 미리 적어 둘 것(다시 물을 때)
 */
export function planDraft(dayKey: string, title: string, now = new Date()): EventDraft {
  const today = formatLocalDate(now);
  return newDraft({ date: dayKey < today ? today : dayKey, title, allDay: 'true' }, [], now);
}
