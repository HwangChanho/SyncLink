/**
 * coupleService — 커플 2.0 연결(시작·초대 미리보기·수락)의 서버 호출만 담당한다.
 *
 * 화면은 Supabase 를 직접 부르지 않고 여기를 거친다(프로젝트 규칙).
 *   - 연결 = 상대 한 사람마다 둘만의 공간 하나(최대 50, 097). 혼자 기다리는 자리는 따로 센다.
 *   - 시작 = 커플 공간이 없을 때만 새로 만든다(있으면 그 공간을 그대로 쓴다 — 두 번 눌러도 하나).
 *   - 수락 = 바로 합류하지 않는다(096). 받은 사람이 요청을 남기고, 부른 사람이 «맞아요»를 눌러야 연결된다.
 *     링크가 다른 사람에게 넘어가도 모르는 사람이 들어오지 못하게 하려는 것이다.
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

/** 연결 하나의 요약 */
export interface CoupleSummary {
  spaceId: string;
  inviteCode: string;
  /** 사귄 날 'YYYY-MM-DD' 또는 null(나중에 정하기) */
  startedOn: string | null;
  /** 상대 — 아직 안 들어왔으면 null(혼자 기다리는 중) */
  partner: CouplePerson | null;
  /** 둘이 된 때(늦게 들어온 사람의 가입 시각, ISO) — 방금 시작해 아직 안 읽었으면 없다 */
  linkedAt?: string | undefined;
}

/** 초대 미리보기 상태(096·097 preview_couple_invite.status 와 1:1). requested = 내가 수락했고 부른 사람의 확인을 기다리는 중 */
export type CoupleInviteStatus =
  | 'ok' | 'requested' | 'self' | 'full' | 'already_coupled' | 'couple_limit' | 'ended' | 'expired' | 'max_uses' | 'not_couple';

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
  | 'already_member' | 'couple_space_full' | 'already_coupled' | 'couple_limit' | 'unknown';

const KNOWN_ERRORS: readonly CoupleInviteErrorCode[] = [
  'invite_invalid', 'not_couple', 'couple_ended', 'invite_expired', 'invite_max_uses',
  'already_member', 'couple_space_full', 'already_coupled', 'couple_limit',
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

/** 내 연결 전부 */
export interface MyCouples {
  /** 상대가 있는 것 — 최근에 만든 것부터 */
  linked: CoupleSummary[];
  /** 아직 상대가 없는 자리(부르는 중) */
  waiting: CoupleSummary | null;
}

/**
 * 내 연결을 모두 읽는다(상대마다 공간 하나, 최대 50 — 097).
 * @returns 끊긴 것은 빼고, 상대가 있는 것과 부르는 중인 자리
 */
export async function getMyCouples(): Promise<MyCouples> {
  const userId = await requireUserId();

  // 1) 내가 속한 공간 id
  const { data: memberships, error: mErr } = await supa
    .from('space_members').select('space_id, joined_at').eq('user_id', userId) as {
      data: { space_id: string; joined_at: string }[] | null; error: Error | null;
    };
  if (mErr) throw mErr;
  const mine = (memberships ?? []).map((m) => m.space_id);
  if (mine.length === 0) return { linked: [], waiting: null };

  // 2) 그중 연결 중인 커플 공간(최근 것부터)
  const { data: spaces, error: sErr } = await supa
    .from('spaces').select('*')
    .in('id', mine).eq('type', 'couple').is('couple_ended_at', null)
    .order('created_at', { ascending: false }) as { data: SpaceRow[] | null; error: Error | null };
  if (sErr) throw sErr;
  if (!spaces?.length) return { linked: [], waiting: null };

  // 3) 상대들(나 말고 다른 구성원)과 그 프로필 — 공개 프로필 뷰(077)만 읽는다
  const { data: members, error: pErr } = await supa
    .from('space_members').select('space_id, user_id, joined_at').in('space_id', spaces.map((s) => s.id)).neq('user_id', userId) as {
      data: { space_id: string; user_id: string; joined_at: string }[] | null; error: Error | null;
    };
  if (pErr) throw pErr;
  const partnerOf = new Map((members ?? []).map((m) => [m.space_id, m.user_id]));

  const people = new Map<string, CouplePerson>();
  if (partnerOf.size > 0) {
    const { data: profiles, error: uErr } = await supa
      .from('member_profiles').select('id, nickname, avatar_url').in('id', [...partnerOf.values()]) as {
        data: MemberProfileRow[] | null; error: Error | null;
      };
    if (uErr) throw uErr;
    for (const p of profiles ?? []) people.set(p.id, { id: p.id, nickname: p.nickname, avatarUrl: p.avatar_url });
  }

  const all = spaces.map((space): CoupleSummary => {
    const id = partnerOf.get(space.id);
    const joined = [...(memberships ?? []), ...(members ?? [])].filter((m) => m.space_id === space.id).map((m) => m.joined_at);
    return {
      spaceId: space.id,
      inviteCode: space.invite_code,
      startedOn: space.couple_started_on,
      // 프로필을 못 찾아도 상대는 있는 것이다(화면이 빈 이름을 «상대»로 바꾼다)
      partner: id ? people.get(id) ?? { id, nickname: '', avatarUrl: null } : null,
      linkedAt: id ? joined.sort().at(-1) : undefined,
    };
  });
  return { linked: all.filter((c) => c.partner), waiting: all.find((c) => !c.partner) ?? null };
}

/**
 * 사귄 날을 저장한다 — 둘 중 누구나(096 set_couple_started_on).
 * 표를 직접 고치면 공간을 만든 사람만 되고, 초대받은 쪽은 오류 없이 0줄만 바뀐다.
 * @param spaceId   - 커플 공간 id
 * @param startedOn - 'YYYY-MM-DD'
 */
export async function setStartedOn(spaceId: string, startedOn: string): Promise<void> {
  await requireUserId();
  const { error } = await supa.rpc('set_couple_started_on', { p_space: spaceId, p_date: startedOn }) as { error: Error | null };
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
  const { linked, waiting } = await getMyCouples();
  const existing = linked[0] ?? waiting;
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
  const { data, error } = await supa.rpc('preview_couple_invite', { p_code: code, p_many: true }) as {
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
 * 초대 수락 — 부른 사람에게 확인을 요청한다(아직 연결되지 않는다). 내 구성원 색은 둘째 자리 색(getMemberColor(1)).
 * @param code - 초대 코드
 * @returns 요청한 커플 공간 id
 * @throws CoupleInviteError — code 로 화면 문구를 고른다
 */
export async function acceptCoupleInvite(code: string): Promise<string> {
  await requireUserId();
  const { data, error } = await supa.rpc('accept_couple_invite', {
    p_code: code,
    p_color: getMemberColor(1),
    p_many: true, // 이 앱은 상대를 여럿 보여 줄 수 있다(옛 앱은 안 보낸다 → 한 명만)
  }) as { data: string | null; error: { message?: string } | null };
  if (error) {
    const key = (error.message ?? '') as CoupleInviteErrorCode;
    throw new CoupleInviteError(KNOWN_ERRORS.includes(key) ? key : 'unknown', error.message);
  }
  if (!data) throw new CoupleInviteError('unknown');
  return data;
}

/** 내 수락 요청을 거둔다(기다리는 화면을 닫을 때). 요청이 없으면 아무 일도 없다. */
export async function cancelCoupleJoin(): Promise<void> {
  await requireUserId();
  const { error } = await supa.rpc('cancel_couple_join') as { error: Error | null };
  if (error) throw error;
}

/**
 * 내 초대를 수락하고 확인을 기다리는 사람들(먼저 온 순).
 * @returns 없으면 빈 목록
 */
export async function listJoinRequests(): Promise<CouplePerson[]> {
  await requireUserId();
  const { data, error } = await supa.rpc('my_couple_join_requests') as {
    data: { user_id: string; nickname: string; avatar_url: string | null }[] | null; error: Error | null;
  };
  if (error) throw error;
  return (data ?? []).map((r) => ({ id: r.user_id, nickname: r.nickname, avatarUrl: r.avatar_url }));
}

/**
 * «○○님이 맞나요?»에 답한다.
 * @param userId - 요청한 사람
 * @param ok     - true = 연결 · false = 거절(서버가 초대 코드를 새것으로 바꿔 옛 링크를 못 쓰게 한다)
 * @returns true = 연결됐다. ok 가 true 여도 그 사이 요청이 사라졌으면 false
 */
export async function answerJoinRequest(userId: string, ok: boolean): Promise<boolean> {
  await requireUserId();
  const { data, error } = await supa.rpc('answer_couple_join', { p_user: userId, p_ok: ok }) as {
    data: boolean | null; error: Error | null;
  };
  if (error) throw error;
  return data === true;
}

/**
 * 보낼 초대 코드를 받는다 — 지금부터 7일 쓸 수 있다(지난 코드면 서버가 새것으로 바꾼다).
 * 화면이 들고 있던 코드를 그대로 보내면 이미 만료됐을 수 있어, «부르기» 때마다 부른다.
 * 부르는 자리가 없으면(이미 상대가 있는 사람이 또 부를 때) 서버가 새로 만든다.
 * @param name - 새로 만들 공간 이름(화면에는 안 보인다)
 * @throws CoupleInviteError — 연결이 이미 50개면 couple_limit
 */
export async function issueInviteCode(name: string): Promise<string> {
  await requireUserId();
  const { data, error } = await supa.rpc('couple_invite_another', { p_name: name, p_color: getMemberColor(0) }) as {
    data: string | null; error: { message?: string } | null;
  };
  if (error?.message === 'couple_limit') throw new CoupleInviteError('couple_limit');
  if (error || !data) throw new Error(error?.message ?? 'couple_invite_another 실패');
  return data;
}

/**
 * 홈에서 상대를 부른다(112) — 상대 휴대폰에 «불러요» 알림. 1분에 한 번.
 * @returns 다시 부를 수 있을 때까지 남은 초(방금 불렀으면 60, 다른 기기에서 이미 불렀으면 그 나머지)
 * @throws 끊긴 연결 · 서버 오류
 */
export async function callPartner(spaceId: string): Promise<number> {
  const { data, error } = await supa.rpc('call_couple_partner', { p_space: spaceId }) as {
    data: { sent: boolean; wait_seconds: number }[] | null; error: { message?: string } | null;
  };
  if (error || !data?.[0]) throw new Error(error?.message ?? 'call_couple_partner 실패');
  return data[0].wait_seconds;
}
