/**
 * coupleAnniversaryService — 직접 넣은 기념일 읽기·넣기·고치기·지우기(2.0 · 넣기부터는 2.2).
 *
 * `new Date('YYYY-MM-DD')` 는 UTC 자정이라 서쪽 시간대에서 하루 앞당겨진다 → 여기서는 날짜 글자를 그대로 돌려주고 계산은 lib/coupleMilestones 가 지역 날짜로 한다.
 * 권한(002 RLS): 읽기·넣기 = 공간 구성원 · 지우기 = 넣은 사람만. 고치기 규칙(UPDATE)은 없다 → updateAnniversary 참고.
 */
import { getCurrentUserId } from '@/lib/supabase';
import type { MilestoneAnniversary } from '@/lib/coupleMilestones';
import { supa } from './space/_internals';

/** 이름 글자 수 상한(화면에서 막는다) */
export const ANNIVERSARY_TITLE_MAX = 30;

/** 직접 넣은 기념일 하나 */
export interface CoupleAnniversary extends MilestoneAnniversary {
  id: string;
  spaceId: string;
  /** 넣은 사람 — 그 사람만 지울 수 있다 */
  createdBy: string;
}

/** anniversaries 에서 읽는 칸 */
interface AnniversaryRow {
  id: string;
  space_id: string;
  title: string;
  date: string;
  repeat_yearly: boolean;
  created_by: string;
}

/**
 * 여러 공간의 기념일을 한 번에(기념일 알림 예약용).
 * @param spaceIds - 공간 id 들(내가 구성원인 것만 돌아온다)
 */
export async function listAnniversariesOf(spaceIds: readonly string[]): Promise<CoupleAnniversary[]> {
  const { data, error } = await supa
    .from('anniversaries').select('id, space_id, title, date, repeat_yearly, created_by')
    .in('space_id', [...spaceIds]).order('created_at') as { data: AnniversaryRow[] | null; error: Error | null };
  if (error) throw error;
  return (data ?? []).map((r) => ({
    id: r.id, spaceId: r.space_id, title: r.title, date: r.date, repeatYearly: r.repeat_yearly, createdBy: r.created_by,
  }));
}

/**
 * 커플 공간의 기념일들.
 * @param spaceId - 커플 공간 id
 */
export const listCoupleAnniversaries = (spaceId: string): Promise<CoupleAnniversary[]> => listAnniversariesOf([spaceId]);

/**
 * 기념일을 넣는다.
 * @param spaceId - 커플 공간 id
 * @param input   - 이름 · 'YYYY-MM-DD' · 매년 여부
 * @returns 새 기념일 id
 */
export async function addAnniversary(spaceId: string, input: MilestoneAnniversary): Promise<string> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('로그인이 필요합니다.');
  const { data, error } = await supa.from('anniversaries').insert({
    space_id: spaceId, title: input.title, date: input.date, repeat_yearly: input.repeatYearly, created_by: userId,
  }).select('id').single() as { data: { id: string } | null; error: Error | null };
  if (error || !data) throw error ?? new Error('기념일 넣기 실패');
  return data.id;
}

/**
 * 내가 넣은 기념일을 고친다 — 표에 고치기 규칙이 없어 새로 넣고 옛것을 지운다(다른 표가 이 id 를 가리키지 않는다).
 * 넣기를 먼저 해서, 중간에 끊겨도 기념일이 사라지지는 않는다. 옛것을 못 지우면 새것을 거둔다.
 * @param item  - 지금 기념일(내가 넣은 것)
 * @param input - 새 값
 */
export async function updateAnniversary(item: CoupleAnniversary, input: MilestoneAnniversary): Promise<void> {
  const added = await addAnniversary(item.spaceId, input);
  try {
    await deleteAnniversary(item.id);
  } catch (error) {
    await deleteAnniversary(added).catch(() => undefined);
    throw error;
  }
}

/**
 * 내가 넣은 기념일을 지운다.
 * @param id - 기념일 id
 * @throws 지워진 줄이 없으면(남이 넣은 것) 오류 — RLS 는 조용히 0줄만 지운다
 */
export async function deleteAnniversary(id: string): Promise<void> {
  const { data, error } = await supa.from('anniversaries').delete().eq('id', id).select('id') as {
    data: { id: string }[] | null; error: Error | null;
  };
  if (error) throw error;
  if (!data?.length) throw new Error('지울 수 없는 기념일');
}
