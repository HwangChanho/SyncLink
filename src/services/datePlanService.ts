/**
 * datePlanService — «약속 잡기»(109)의 서버 호출만 담당한다. 표는 직접 읽지 못하고 함수로만 다룬다.
 */
import { formatLocalDate, parseLocalDate } from '@/lib/coupleDays';
import type { DatePlan } from '@/lib/datePlan';
import type { EventDraft } from '@/lib/eventDraft';
import { supa } from './space/_internals';

/** 하루 20건을 넘김 — 화면이 이 오류만 다른 말로 알린다 */
export class PlanLimitError extends Error {}
/** 그사이 상대가 거뒀거나 날이 지남 */
export class PlanGoneError extends Error {}

/** 109 couple_date_requests_list 한 행 */
interface PlanRow {
  id: string;
  mine: boolean;
  title: string;
  /** 청한 사람이 고른 달력 날짜 */
  day: string;
  start_at: string;
  end_at: string;
  all_day: boolean;
  status: DatePlan['status'];
  reason: string | null;
}

type Failure = { message?: string } | null;

/** 아직 볼 것이 남은 약속(답할 것 · 기다리는 것 · 답이 온 것) */
export async function listPlans(spaceId: string): Promise<DatePlan[]> {
  const { data, error } = await supa.rpc('couple_date_requests_list', { p_space: spaceId }) as { data: PlanRow[] | null; error: Failure };
  if (error) throw new Error(error.message ?? 'couple_date_requests_list 실패');
  return (data ?? []).map((r) => {
    const start = new Date(r.start_at);
    // 하루 종일은 시각이 아니라 날짜다 — 시간대가 다른 상대에게도 고른 그날로 보이게 옮긴다(같은 시간대면 0)
    const shift = r.all_day ? (parseLocalDate(r.day) ?? start).getTime() - start.getTime() : 0;
    return {
      id: r.id, mine: r.mine, title: r.title,
      startAt: new Date(start.getTime() + shift), endAt: new Date(Date.parse(r.end_at) + shift),
      allDay: r.all_day, status: r.status, reason: r.reason,
    };
  });
}

/**
 * 약속을 청한다(상대에게 알림이 간다).
 * @throws PlanLimitError — 하루 상한
 */
export async function sendPlan(spaceId: string, draft: Pick<EventDraft, 'title' | 'startAt' | 'endAt' | 'allDay'>): Promise<void> {
  const { error } = await supa.rpc('send_couple_date_request', {
    p_space: spaceId,
    p_title: draft.title.trim(),
    p_day: formatLocalDate(draft.startAt),
    p_start_at: draft.startAt.toISOString(),
    p_end_at: draft.endAt.toISOString(),
    p_all_day: draft.allDay,
  }) as { error: Failure };
  if (error?.message === 'limit') throw new PlanLimitError();
  if (error) throw new Error(error.message ?? 'send_couple_date_request 실패');
}

/**
 * 받은 약속에 답한다. 좋다고 하면 서버가 둘의 일정을 만든다.
 * @param reason - 안 되는 이유(비워도 된다)
 * @throws PlanGoneError — 그사이 거뒀거나 날이 지남
 */
export async function answerPlan(id: string, ok: boolean, reason = ''): Promise<void> {
  const { error } = await supa.rpc('answer_couple_date_request', { p_id: id, p_ok: ok, p_reason: reason.trim() }) as { error: Failure };
  if (error?.message === 'gone') throw new PlanGoneError();
  if (error) throw new Error(error.message ?? 'answer_couple_date_request 실패');
}

/** 답이 오기 전에 거둔다. @returns 그사이 답이 왔으면 false */
export async function cancelPlan(id: string): Promise<boolean> {
  const { data, error } = await supa.rpc('cancel_couple_date_request', { p_id: id }) as { data: boolean | null; error: Failure };
  if (error) throw new Error(error.message ?? 'cancel_couple_date_request 실패');
  return data === true;
}

/** 온 답을 확인했다 — 목록에서 사라진다 */
export async function clearPlan(id: string): Promise<void> {
  const { error } = await supa.rpc('clear_couple_date_request', { p_id: id }) as { error: Failure };
  if (error) throw new Error(error.message ?? 'clear_couple_date_request 실패');
}
