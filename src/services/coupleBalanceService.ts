/**
 * coupleBalanceService — «둘 중 하나»(102·106)의 서버 호출만 담당한다. 표는 직접 읽지 못하고 함수로만 다룬다.
 */
import type { BalancePick, BalanceState } from '@/lib/coupleBalance';
import { supa } from './space/_internals';

/** 106 couple_balance_now 한 행 */
interface StateRow {
  round: number;
  my_pick: BalancePick | null;
  partner_picked: boolean;
  last_round: number | null;
  last_my_pick: BalancePick | null;
  last_partner_pick: BalancePick | null;
  last_done_at: string | null;
  spicy_mine: boolean;
  spicy_on: boolean;
}

/**
 * 지금 문제와 마지막으로 둘 다 고른 문제.
 * @param spaceId - 커플 공간 id
 */
export async function getBalance(spaceId: string): Promise<BalanceState> {
  const { data, error } = await supa.rpc('couple_balance_now', { p_space: spaceId }) as {
    data: StateRow[] | null; error: { message?: string } | null;
  };
  const row = data?.[0];
  if (error || !row) throw new Error(error?.message ?? 'couple_balance_now: 빈 결과');
  const { last_round: round, last_my_pick: mine, last_partner_pick: partner, last_done_at: doneAt } = row;
  return {
    round: row.round,
    mine: row.my_pick,
    partnerPicked: row.partner_picked,
    last: round != null && mine != null && partner != null && doneAt != null ? { round, mine, partner, doneAt } : null,
    spicyMine: row.spicy_mine,
    spicyOn: row.spicy_on,
  };
}

/**
 * 고르기(상대가 고르기 전까지는 다시 불러 바꿀 수 있다).
 * @param spaceId - 커플 공간 id
 * @param round   - 화면에 보이던 문제 번호(그사이 끝났으면 서버가 거절한다)
 * @param pick    - 고른 쪽
 */
export async function pickBalance(spaceId: string, round: number, pick: BalancePick): Promise<void> {
  const { error } = await supa.rpc('pick_couple_balance', { p_space: spaceId, p_round: round, p_pick: pick }) as {
    error: { message?: string } | null;
  };
  if (error) throw new Error(error.message ?? 'pick_couple_balance 실패');
}

/**
 * 매운맛 켜기·끄기. 켜기는 성인 확인을 받은 뒤에만 부른다. 끄면 서버가 이 연결의 매운맛 답을 모두 지운다.
 * @param spaceId - 커플 공간 id
 * @param on      - 켜면 true
 */
export async function setSpicy(spaceId: string, on: boolean): Promise<void> {
  const { error } = await supa.rpc('set_couple_spicy', { p_space: spaceId, p_on: on }) as { error: { message?: string } | null };
  if (error) throw new Error(error.message ?? 'set_couple_spicy 실패');
}
