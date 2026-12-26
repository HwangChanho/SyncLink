/**
 * coupleLetterService — «나중에 열리는 편지»(104)의 서버 호출만 담당한다. 표는 직접 읽지 못하고 함수로만 다룬다.
 */
import { parseLocalDate } from '@/lib/coupleDays';
import type { CoupleLetter } from '@/lib/coupleLetter';
import { supa } from './space/_internals';

/** 하루 20통을 넘김 — 화면이 이 오류만 다른 말로 알린다 */
export class LetterLimitError extends Error {}

/** 104 couple_letters_list 한 행 */
interface LetterRow {
  id: string;
  mine: boolean;
  body: string | null;
  open_on: string;
  open_at: string;
  opened_at: string | null;
}

type Failure = { message?: string } | null;

/** 편지 목록(새것부터) */
export async function listLetters(spaceId: string): Promise<CoupleLetter[]> {
  const { data, error } = await supa.rpc('couple_letters_list', { p_space: spaceId }) as { data: LetterRow[] | null; error: Failure };
  if (error) throw new Error(error.message ?? 'couple_letters_list 실패');
  return (data ?? []).map((r) => ({
    id: r.id, mine: r.mine, body: r.body, openOn: r.open_on, openAt: new Date(r.open_at), openedAt: r.opened_at,
  }));
}

/**
 * 편지를 보낸다.
 * @param openOn - 열리는 날 'YYYY-MM-DD'. 이 휴대폰의 그날 0시에 열린다(오늘이면 바로 열린다)
 * @throws LetterLimitError — 하루 상한
 */
export async function sendLetter(spaceId: string, body: string, openOn: string): Promise<void> {
  const openAt = parseLocalDate(openOn);
  if (!openAt) throw new Error('열리는 날이 틀림');
  const { error } = await supa.rpc('send_couple_letter', {
    p_space: spaceId, p_body: body, p_open_on: openOn, p_open_at: openAt.toISOString(),
  }) as { error: Failure };
  if (error?.message === 'limit') throw new LetterLimitError();
  if (error) throw new Error(error.message ?? 'send_couple_letter 실패');
}

/** 상대 편지를 연다. @returns 글. 아직 못 열거나 그사이 지워졌으면 null */
export async function openLetter(id: string): Promise<string | null> {
  const { data, error } = await supa.rpc('open_couple_letter', { p_id: id }) as { data: string | null; error: Failure };
  if (error) throw new Error(error.message ?? 'open_couple_letter 실패');
  return data;
}

/** 내가 쓴 편지를 지운다 */
export async function deleteLetter(id: string): Promise<void> {
  const { error } = await supa.rpc('delete_couple_letter', { p_id: id }) as { error: Failure };
  if (error) throw new Error(error.message ?? 'delete_couple_letter 실패');
}
