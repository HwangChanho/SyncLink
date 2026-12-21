/**
 * coupleEndService — 연결 끊기와 보관 중인 지난 기록 목록의 서버 호출만 담당한다(2.0 · 서버 함수 090).
 *
 *   - 끊기 = end_couple(끊김 표시 · 위치 지우기 · 상대에게 알림)
 *   - 지난 기록 = my_ended_couples(90일이 안 지난 것, 최근 것부터)
 * 다시 잇기는 따로 없다 — 같은 두 사람이 다시 초대·수락하면 서버가 옛 공간을 되살린다.
 */
import { supa } from './space/_internals';

/** 보관 중인 지난 커플 하나 */
export interface EndedCouple {
  spaceId: string;
  /** 끊긴 시각(ISO) */
  endedAt: string;
  /** 누가 끊었나 — null = 상대가 탈퇴함 */
  endedBy: 'me' | 'partner' | null;
  /** 상대 별명 — 상대가 탈퇴했거나 혼자 쓰던 기록이면 null */
  partnerName: string | null;
  photoCount: number;
  /** 내가 답한 질문 수 */
  answerCount: number;
}

/** my_ended_couples 한 행 */
interface EndedRow {
  space_id: string;
  ended_at: string;
  ended_by: 'me' | 'partner' | null;
  partner_nickname: string | null;
  photo_count: number;
  answer_count: number;
}

/**
 * 연결을 끊는다. 되돌리려면 두 사람이 다시 초대·수락해야 한다.
 * @param spaceId - 내 커플 공간 id
 * @throws 서버 오류(이미 끊겼거나 아직 혼자)
 */
export async function endCouple(spaceId: string): Promise<void> {
  const { error } = await supa.rpc('end_couple', { p_space: spaceId }) as { error: { message?: string } | null };
  if (error) throw new Error(error.message ?? 'end_couple 실패');
}

/** @returns 보관 중인 지난 커플들 — 최근에 끊긴 것부터. 없으면 빈 목록 */
export async function listEndedCouples(): Promise<EndedCouple[]> {
  const { data, error } = await supa.rpc('my_ended_couples') as {
    data: EndedRow[] | null; error: { message?: string } | null;
  };
  if (error) throw new Error(error.message ?? 'my_ended_couples 실패');
  return (data ?? []).map((r) => ({
    spaceId: r.space_id,
    endedAt: r.ended_at,
    endedBy: r.ended_by,
    partnerName: r.partner_nickname,
    photoCount: r.photo_count,
    answerCount: r.answer_count,
  }));
}
