/**
 * coupleAnniversaryService — 둘의 홈 «다음 기념일»에 쓸 직접 넣은 기념일 읽기(2.0).
 *
 * 기존 space/anniversaries 의 Anniversary.date 는 `new Date('YYYY-MM-DD')`(UTC 자정)로 바뀌어
 * 서쪽 시간대에서 하루 앞당겨진다 → 여기서는 날짜 글자를 그대로 돌려주고 계산은 lib/coupleMilestones 가 지역 날짜로 한다.
 */
import type { MilestoneAnniversary } from '@/lib/coupleMilestones';
import { supa } from './space/_internals';

/** anniversaries 에서 읽는 칸 */
interface AnniversaryDateRow {
  title: string;
  date: string;
  repeat_yearly: boolean;
}

/**
 * 커플 공간의 기념일들(RLS: 공간 구성원만).
 * @param spaceId - 커플 공간 id
 * @returns 이름·날짜('YYYY-MM-DD')·매년 여부
 */
export async function listCoupleAnniversaries(spaceId: string): Promise<MilestoneAnniversary[]> {
  const { data, error } = await supa
    .from('anniversaries').select('title, date, repeat_yearly')
    .eq('space_id', spaceId) as { data: AnniversaryDateRow[] | null; error: Error | null };
  if (error) throw error;
  return (data ?? []).map((r) => ({ title: r.title, date: r.date, repeatYearly: r.repeat_yearly }));
}
