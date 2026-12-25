/**
 * coupleMoodService — 마음 날씨(100)의 서버 호출만 담당한다.
 * 쓰기는 set_couple_mood 하나로 한다(저장 + 상대 알림, 10분에 한 번은 서버가 판정).
 */
import { MOODS, type CoupleMood, type Mood } from '@/lib/coupleMood';
import { supa } from './space/_internals';

/**
 * 두 사람의 마지막 마음.
 * @param spaceId - 커플 공간 id
 * @returns 고른 적이 없거나 지운 사람은 빠진다. 이 앱이 모르는 마음(새 판에서 늘어난 것)도 뺀다
 */
export async function getMoods(spaceId: string): Promise<CoupleMood[]> {
  const { data, error } = await supa
    .from('couple_moods').select('user_id, mood, updated_at').eq('space_id', spaceId) as {
      data: { user_id: string; mood: string | null; updated_at: string }[] | null; error: Error | null;
    };
  if (error) throw error;
  return (data ?? [])
    .filter((r) => (MOODS as readonly (string | null)[]).includes(r.mood))
    .map((r) => ({ userId: r.user_id, mood: r.mood as Mood, at: r.updated_at }));
}

/**
 * 내 마음 바꾸기.
 * @param spaceId - 커플 공간 id
 * @param mood    - 고른 마음, null = 지우기
 */
export async function setMood(spaceId: string, mood: Mood | null): Promise<void> {
  const { error } = await supa.rpc('set_couple_mood', { p_space: spaceId, p_mood: mood }) as { error: { message?: string } | null };
  if (error) throw new Error(error.message ?? 'set_couple_mood 실패');
}
