/** coupleVisitService — «앱을 열었다»를 서버에 적고, 오래 비웠는지 묻는 일만 담당한다(서버 함수 114) */
import { supa } from './space/_internals';

/**
 * @param ack - true = «아직 함께인가요?»에 답했다(지금 연 것으로 적는다)
 * @returns 30일 넘게 비웠으면 마지막으로 연 때(ISO), 아니면 null
 * @throws 서버 오류
 */
export async function visitCouple(ack = false): Promise<string | null> {
  const { data, error } = await supa.rpc('couple_visit', { p_ack: ack }) as {
    data: string | null; error: { message?: string } | null;
  };
  if (error) throw new Error(error.message ?? 'couple_visit 실패');
  return data;
}
