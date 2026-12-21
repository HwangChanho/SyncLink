/**
 * coupleService — 커플 2.0 연결(시작·초대 미리보기·수락)의 서버 호출만 담당한다.
 *
 * 화면은 Supabase 를 직접 부르지 않고 여기를 거친다(프로젝트 규칙).
 *   - 내 커플 = 연결 중(couple_ended_at 없음)인 커플 공간 중 가장 최근 것. 혼자 기다리는 상태도 포함.
 *   - 시작 = 커플 공간이 없을 때만 새로 만든다(있으면 그 공간을 그대로 쓴다 — 두 번 눌러도 하나).
 *   - 수락 = 서버 RPC(084 accept_couple_invite)가 검사·합류·혼자 공간 정리를 한 번에 한다.
 * 서버 오류 키는 CoupleInviteError.code 로 넘기고, 화면이 4개 언어 문구로 바꾼다.
 */
import { getCurrentUserId } from '@/lib/supabase';
import { getMemberColor } from '@/constants/colors';
import type { SpaceRow, MemberProfileRow } from '@/types';
import { supa } from './space/_internals';
import { createSpace } from './space/crud';

/** 상대(또는 보낸 사람) 프로필 — 화면에 쓰는 값만 */
export interface CouplePerson {
  id: string;
  nickname: string;
  avatarUrl: string | null;
}

/** 내 커플 요약 */
export interface CoupleSummary {
  spaceId: string;
  inviteCode: string;
  /** 사귄 날 'YYYY-MM-DD' 또는 null(나중에 정하기) */
  startedOn: string | null;
  /** 상대 — 아직 안 들어왔으면 null(혼자 기다리는 중) */
  partner: CouplePerson | null;
}

/** 초대 미리보기 상태(084 preview_couple_invite.status 와 1:1) */
export type CoupleInviteStatus =
  | 'ok' | 'self' | 'full' | 'already_coupled' | 'ended' | 'expired' | 'max_uses' | 'not_couple';

/** 초대 미리보기 */
export interface CoupleInvitePreview {
  spaceId: string;
  status: CoupleInviteStatus;
  inviter: { nickname: string; avatarUrl: string | null } | null;
  startedOn: string | null;
  /** 보낸 사람이 먼저 남긴 답 수(봉투 숫자) */
  waitingAnswers: number;
}

/** 수락 실패 키(084 accept_couple_invite 의 raise 메시지와 1:1) + 알 수 없음 */
export type CoupleInviteErrorCode =
  | 'invite_invalid' | 'not_couple' | 'couple_ended' | 'invite_expired' | 'invite_max_uses'
  | 'already_member' | 'couple_space_full' | 'already_coupled' | 'unknown';

const KNOWN_ERRORS: readonly CoupleInviteErrorCode[] = [
  'invite_invalid', 'not_couple', 'couple_ended', 'invite_expired', 'invite_max_uses',
  'already_member', 'couple_space_full', 'already_coupled',
];

/** 화면이 code 로 문구를 고르는 오류 */
export class CoupleInviteError extends Error {
  constructor(public readonly code: CoupleInviteErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'CoupleInviteError';
  }
}

/** preview_couple_invite 가 돌려주는 한 행 */
interface PreviewRow {
  space_id: string;
  status: string;
  inviter_nickname: string | null;
  inviter_avatar_url: string | null;
  started_on: string | null;
  waiting_answers: number;
}

/**
 * 로그인한 사용자 id. 없으면 오류(이 서비스의 모든 호출은 로그인 뒤에만 쓴다).
 * @returns 사용자 id
 */
async function requireUserId(): Promise<string> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('로그인이 필요합니다.');
  return userId;
}

/**
 * 내 커플을 찾는다.
 *
 * @returns 연결 중인 커플(혼자 기다리는 상태 포함) 또는 null(아직 시작 안 함)
 * 주의: 커플 공간이 여러 개면(옛 앱에서 만든 것) 가장 최근 것을 쓴다 — 2.0 의 «사용자당 하나» 제약은 출시 때 건다.
 */
export async function getMyCouple(): Promise<CoupleSummary | null> {
  const userId = await requireUserId();

  // 1) 내가 속한 공간 id
  const { data: memberships, error: mErr } = await supa
    .from('space_members').select('space_id').eq('user_id', userId) as {
      data: { space_id: string }[] | null; error: Error | null;
    };
  if (mErr) throw mErr;
  const spaceIds = (memberships ?? []).map((m) => m.space_id);
  if (spaceIds.length === 0) return null;

  // 2) 그중 연결 중인 커플 공간(가장 최근)
  const { data: spaces, error: sErr } = await supa
    .from('spaces').select('*')
    .in('id', spaceIds).eq('type', 'couple').is('couple_ended_at', null)
    .order('created_at', { ascending: false }).limit(1) as { data: SpaceRow[] | null; error: Error | null };
  if (sErr) throw sErr;
  const space = spaces?.[0];
  if (!space) return null;

  // 3) 상대(나 말고 다른 구성원) 프로필 — 공개 프로필 뷰(077)만 읽는다
  const { data: members, error: pErr } = await supa
    .from('space_members').select('user_id').eq('space_id', space.id) as {
      data: { user_id: string }[] | null; error: Error | null;
    };
  if (pErr) throw pErr;
  const partnerId = (members ?? []).map((m) => m.user_id).find((id) => id !== userId) ?? null;

  let partner: CouplePerson | null = null;
  if (partnerId) {
    const { data: profiles, error: uErr } = await supa
      .from('member_profiles').select('id, nickname, avatar_url').eq('id', partnerId) as {
        data: MemberProfileRow[] | null; error: Error | null;
      };
    if (uErr) throw uErr;
    const p = profiles?.[0];
    if (p) partner = { id: p.id, nickname: p.nickname, avatarUrl: p.avatar_url };
  }

  return {
    spaceId: space.id,
    inviteCode: space.invite_code,
    startedOn: space.couple_started_on,
    partner,
  };
}

/**
 * 사귄 날을 저장한다(공간을 만든 사람 = owner 만 — spaces_update_owner 정책).
 * @param spaceId   - 커플 공간 id
 * @param startedOn - 'YYYY-MM-DD' 또는 null(지우기)
 */
export async function setStartedOn(spaceId: string, startedOn: string | null): Promise<void> {
  await requireUserId();
  const { error } = await supa
    .from('spaces').update({ couple_started_on: startedOn }).eq('id', spaceId) as { error: Error | null };
  if (error) throw error;
}

/**
 * 커플을 시작한다 — 없으면 커플 공간을 만들고, 있으면 그대로 쓴다. 사귄 날을 함께 저장한다.
 *
 * @param input.name      - 공간 이름(옛 화면이 쓰는 칸 — 2.0 화면에는 보이지 않는다)
 * @param input.startedOn - 'YYYY-MM-DD' 또는 null(나중에 정하기)
 * @returns 시작한(또는 이미 있던) 커플
 */
export async function startCouple(input: { name: string; startedOn: string | null }): Promise<CoupleSummary> {
  const existing = await getMyCouple();
  if (existing) {
    // 이미 있는 공간이면 날짜만 맞춘다(바뀐 경우에만 쓴다)
    if (input.startedOn && input.startedOn !== existing.startedOn) {
      await setStartedOn(existing.spaceId, input.startedOn);
      return { ...existing, startedOn: input.startedOn };
    }
    return existing;
  }

  const space = await createSpace({ name: input.name, type: 'couple' });
  if (input.startedOn) await setStartedOn(space.id, input.startedOn);
  return { spaceId: space.id, inviteCode: space.inviteCode, startedOn: input.startedOn, partner: null };
}

/**
 * 1.x 그룹 공간에 아직 들어 있는지(그룹 공간이 없어졌다는 안내를 띄울지).
 * @returns 그룹 공간이 하나라도 있으면 true
 */
export async function isInGroupSpace(): Promise<boolean> {
  const { data, error } = await supa
    .from('space_members').select('space_id, spaces!inner(type)')
    .eq('user_id', await requireUserId()).eq('spaces.type', 'group').limit(1) as {
      data: { space_id: string }[] | null; error: Error | null;
    };
  if (error) throw error;
  return (data ?? []).length > 0;
}

/**
 * 초대 미리보기.
 * @param code - 초대 코드
 * @returns 미리보기, 없는 코드면 null
 */
export async function previewCoupleInvite(code: string): Promise<CoupleInvitePreview | null> {
  await requireUserId();
  const { data, error } = await supa.rpc('preview_couple_invite', { p_code: code }) as {
    data: PreviewRow[] | null; error: { message?: string } | null;
  };
  if (error) throw new Error(error.message ?? 'preview_couple_invite 실패');
  const row = data?.[0];
  if (!row) return null;
  return {
    spaceId: row.space_id,
    status: row.status as CoupleInviteStatus,
    inviter: row.inviter_nickname != null ? { nickname: row.inviter_nickname, avatarUrl: row.inviter_avatar_url } : null,
    startedOn: row.started_on,
    waitingAnswers: row.waiting_answers ?? 0,
  };
}

/**
 * 초대 수락. 내 구성원 색은 둘째 자리 색(getMemberColor(1)).
 * @param code - 초대 코드
 * @returns 합류한 커플 공간 id
 * @throws CoupleInviteError — code 로 화면 문구를 고른다
 */
export async function acceptCoupleInvite(code: string): Promise<string> {
  await requireUserId();
  const { data, error } = await supa.rpc('accept_couple_invite', {
    p_code: code,
    p_color: getMemberColor(1),
  }) as { data: string | null; error: { message?: string } | null };
  if (error) {
    const key = (error.message ?? '') as CoupleInviteErrorCode;
    throw new CoupleInviteError(KNOWN_ERRORS.includes(key) ? key : 'unknown', error.message);
  }
  if (!data) throw new CoupleInviteError('unknown');
  return data;
}
