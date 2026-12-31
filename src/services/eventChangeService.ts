/**
 * eventChangeService — 상대가 넣은 일정을 물어보고 바꾸기·지우기(111)의 서버 호출만. 표는 함수로만 다룬다.
 */
import type { EventChange, EventPatch } from '@/lib/eventChange';
import { PlanGoneError, PlanLimitError } from './datePlanService';
import { supa } from './space/_internals';

/** 111 couple_event_changes_list 한 행 */
interface ChangeRow {
  id: string;
  mine: boolean;
  kind: EventChange['kind'];
  title: string;
  patch: EventPatch;
  now_values: EventPatch | null;
  status: EventChange['status'];
  reason: string | null;
}

type Failure = { message?: string } | null;

/** 아직 볼 것이 남은 요청(답할 것 · 기다리는 것 · 답이 온 것) */
export async function listEventChanges(spaceId: string): Promise<EventChange[]> {
  const { data, error } = await supa.rpc('couple_event_changes_list', { p_space: spaceId }) as { data: ChangeRow[] | null; error: Failure };
  if (error) throw new Error(error.message ?? 'couple_event_changes_list 실패');
  return (data ?? []).map((r) => ({
    id: r.id, mine: r.mine, kind: r.kind, title: r.title, patch: r.patch, now: r.now_values, status: r.status, reason: r.reason,
  }));
}

/**
 * 상대에게 묻는다(알림이 간다). 같은 일정에 먼저 물은 것은 새것으로 바뀐다.
 * @param patch - 바꿀 칸. null 이면 «지우기»
 * @throws PlanLimitError — 하루 20번 · PlanGoneError — 그사이 지워졌거나 안 보이는 일정
 */
export async function askEventChange(spaceId: string, eventId: string, patch: EventPatch | null): Promise<void> {
  const { error } = await supa.rpc('send_couple_event_change', {
    p_space: spaceId, p_event: eventId, p_kind: patch ? 'edit' : 'delete', p_patch: patch ?? {},
  }) as { error: Failure };
  if (error?.message === 'limit') throw new PlanLimitError();
  if (error?.message === 'gone') throw new PlanGoneError();
  if (error) throw new Error(error.message ?? 'send_couple_event_change 실패');
}

/**
 * 내 일정을 바꾸자는 요청에 답한다. 좋다고 하면 서버가 바로 바꾼다(지운다).
 * @param reason - 안 되는 이유(비워도 된다)
 * @throws PlanGoneError — 그사이 거뒀거나 일정이 없어짐
 */
export async function answerEventChange(id: string, ok: boolean, reason = ''): Promise<void> {
  const { error } = await supa.rpc('answer_couple_event_change', { p_id: id, p_ok: ok, p_reason: reason.trim() }) as { error: Failure };
  if (error?.message === 'gone') throw new PlanGoneError();
  if (error) throw new Error(error.message ?? 'answer_couple_event_change 실패');
}

/** 답이 오기 전에 거둔다. @returns 그사이 답이 왔으면 false */
export async function cancelEventChange(id: string): Promise<boolean> {
  const { data, error } = await supa.rpc('cancel_couple_event_change', { p_id: id }) as { data: boolean | null; error: Failure };
  if (error) throw new Error(error.message ?? 'cancel_couple_event_change 실패');
  return data === true;
}

/** 온 답을 확인했다 — 목록에서 사라진다 */
export async function clearEventChange(id: string): Promise<void> {
  const { error } = await supa.rpc('clear_couple_event_change', { p_id: id }) as { error: Failure };
  if (error) throw new Error(error.message ?? 'clear_couple_event_change 실패');
}
