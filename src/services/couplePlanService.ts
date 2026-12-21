/**
 * couplePlanService — «커플 상대가 Pro 인가» 한 가지만 묻는다(2.0 «한 명이 결제하면 둘 다»).
 *
 * 판정은 DB 함수 couple_partner_is_pro(087)가 한다 — 상대의 구독 칸을 앱이 직접 읽지 않는다.
 */
import { supa } from './space/_internals';

/**
 * 연결 중인 커플 상대가 Pro 인지 묻는다.
 * @returns 상대가 Pro 면 true(커플 없음·혼자 기다림·끊김은 false)
 * @throws 서버를 못 읽으면 오류 — 부르는 쪽이 옛 값을 유지할지 정한다
 */
export async function getPartnerIsPro(): Promise<boolean> {
  const { data, error } = await supa.rpc('couple_partner_is_pro') as { data: boolean | null; error: Error | null };
  if (error) throw error;
  return data === true;
}
