/**
 * coupleAnniversaryService — 직접 넣은 기념일 읽기·넣기·고치기·지우기(2.0 · 넣기부터는 2.2).
 *
 * `new Date('YYYY-MM-DD')` 는 UTC 자정이라 서쪽 시간대에서 하루 앞당겨진다 → 여기서는 날짜 글자를 그대로 돌려주고 계산은 lib/coupleMilestones 가 지역 날짜로 한다.
 * 권한(002 RLS): 읽기·넣기 = 공간 구성원 · 지우기 = 넣은 사람만. 고치기 규칙(UPDATE)은 없다 → updateAnniversary 참고.
 */
import i18n from '@/lib/i18n';
import { getCurrentUserId } from '@/lib/supabase';
import type { MilestoneAnniversary } from '@/lib/coupleMilestones';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';
import { supa } from './space/_internals';

/** 이름 글자 수 상한(화면에서 막는다) */
export const ANNIVERSARY_TITLE_MAX = 30;

/** 넣을 값 — partnerBirthday 는 «내 상대의 생일»(107) */
export interface AnniversaryInput extends MilestoneAnniversary {
  partnerBirthday?: boolean;
}

/** 직접 넣은 기념일 하나 — 상대 생일이면 title 은 이미 보는 사람에 맞춘 이름이다 */
export interface CoupleAnniversary extends MilestoneAnniversary {
  id: string;
  spaceId: string;
  /** 넣은 사람 — 그 사람만 지울 수 있다 */
  createdBy: string;
  /** 넣은 사람의 상대 생일인가 */
  partnerBirthday: boolean;
}

/** anniversaries 에서 읽는 칸 */
interface AnniversaryRow {
  id: string;
  space_id: string;
  title: string;
  date: string;
  repeat_yearly: boolean;
  created_by: string;
  partner_birthday: boolean;
}

/**
 * 상대 생일의 이름 — 내가 넣었으면 «상대 이름 생일», 상대가 넣었으면 «내 이름 생일».
 * 연결 전이거나 이름을 모르면 «상대 생일»·«나 생일»처럼 부르는 말로 쓴다.
 * @param spaceId - 그 상대와의 공간
 * @param mine    - 내가 넣은 것인가(= 상대의 생일인가)
 */
export function birthdayTitle(spaceId: string, mine = true): string {
  const { couple, couples } = useCoupleStore.getState();
  const partner = [couple, ...couples].find((c) => c?.spaceId === spaceId)?.partner;
  const name = mine
    ? partner?.nickname || i18n.t('couple.q_partner_default')
    : useAuthStore.getState().user?.nickname || i18n.t('couple.me');
  return i18n.t('couple.a_birthday', { name });
}

/**
 * 여러 공간의 기념일을 한 번에(기념일 알림 예약용).
 * @param spaceIds - 공간 id 들(내가 구성원인 것만 돌아온다)
 */
export async function listAnniversariesOf(spaceIds: readonly string[]): Promise<CoupleAnniversary[]> {
  const { data, error } = await supa
    .from('anniversaries').select('id, space_id, title, date, repeat_yearly, created_by, partner_birthday')
    .in('space_id', [...spaceIds]).order('created_at') as { data: AnniversaryRow[] | null; error: Error | null };
  if (error) throw error;
  const myId = useAuthStore.getState().user?.id;
  return (data ?? []).map((r) => ({
    id: r.id, spaceId: r.space_id, title: r.partner_birthday ? birthdayTitle(r.space_id, r.created_by === myId) : r.title,
    date: r.date, repeatYearly: r.repeat_yearly, createdBy: r.created_by, partnerBirthday: r.partner_birthday,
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
export async function addAnniversary(spaceId: string, input: AnniversaryInput): Promise<string> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('로그인이 필요합니다.');
  const { data, error } = await supa.from('anniversaries').insert({
    space_id: spaceId, title: input.title, date: input.date, repeat_yearly: input.repeatYearly, created_by: userId,
    partner_birthday: input.partnerBirthday ?? false,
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
export async function updateAnniversary(item: CoupleAnniversary, input: AnniversaryInput): Promise<void> {
  const added = await addAnniversary(item.spaceId, input);
  try {
    await deleteAnniversary(item.id);
  } catch (error) {
    await deleteAnniversary(added).catch(() => undefined);
    throw error;
  }
}

/** 내가 넣어 둔 상대 생일(없으면 undefined) */
export function myPartnerBirthday(list: readonly CoupleAnniversary[] | null): CoupleAnniversary | undefined {
  const myId = useAuthStore.getState().user?.id;
  return list?.find((a) => a.partnerBirthday && a.createdBy === myId);
}

/**
 * 상대 생일을 정한다 — 이미 넣었으면 그것을 고친다. 연결 전 공간에도 넣을 수 있고, 연결되면 함께 옮겨진다(097).
 * @param spaceId - 커플 공간 id
 * @param date    - 'YYYY-MM-DD'(해는 몰라도 된다 — 매년 그날로 센다)
 */
export async function setPartnerBirthday(spaceId: string, date: string): Promise<void> {
  const old = myPartnerBirthday(await listCoupleAnniversaries(spaceId));
  if (old?.date === date) return;
  const input = { title: birthdayTitle(spaceId).slice(0, ANNIVERSARY_TITLE_MAX), date, repeatYearly: true, partnerBirthday: true };
  await (old ? updateAnniversary(old, input) : addAnniversary(spaceId, input));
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
