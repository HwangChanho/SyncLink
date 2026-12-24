/**
 * couplePlanService — 둘이 Pro 를 함께 쓰는 일(2.0 «한 명이 결제하면 둘 다» · 097 «상대가 여럿이면 고른 한 사람과»).
 *
 * 판정은 DB 함수 couple_partner_is_pro(087)가 한다 — 상대의 구독 칸을 앱이 직접 읽지 않는다.
 */
import { supa } from './space/_internals';

/**
 * 상대 덕분에 내가 Pro 인지 묻는다.
 * @returns Pro 인 상대가 나와 함께 쓰기로 했으면 true(연결 없음·끊김·다른 상대를 고름은 false)
 * @throws 서버를 못 읽으면 오류 — 부르는 쪽이 옛 값을 유지할지 정한다
 */
export async function getPartnerIsPro(): Promise<boolean> {
  const { data, error } = await supa.rpc('couple_partner_is_pro') as { data: boolean | null; error: Error | null };
  if (error) throw error;
  return data === true;
}

/**
 * 내 Pro 를 함께 쓰는 상대.
 * @returns 그 상대와의 공간 id(안 골랐으면 가장 먼저 연결된 상대), 연결이 없으면 null
 */
export async function getProSpace(): Promise<string | null> {
  const { data, error } = await supa.rpc('couple_pro_space') as { data: string | null; error: Error | null };
  if (error) throw error;
  return data;
}

/** 내 Pro 를 함께 쓸 상대를 바꾼다 — 앞서 함께 쓰던 상대는 바로 무료가 된다 */
export async function setProSpace(spaceId: string): Promise<void> {
  const { error } = await supa.rpc('set_couple_pro_space', { p_space: spaceId }) as { error: Error | null };
  if (error) throw error;
}
