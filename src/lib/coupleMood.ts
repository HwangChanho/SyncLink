/**
 * coupleMood — 마음 날씨(100)의 종류와 «아직 보여 줄 마음인가» 판정. 서버·화면을 모르는 순수 계산만 둔다.
 */

/** 고를 수 있는 마음 — DB 제약(couple_moods.mood)·알림 문구(dispatch-notifications)와 같은 이름을 쓴다 */
export const MOODS = ['sun', 'miss', 'cloud', 'rain', 'storm', 'moon'] as const;
export type Mood = (typeof MOODS)[number];

/** 한 사람의 마지막 마음 */
export interface CoupleMood {
  userId: string;
  mood: Mood;
  /** 고른 시각(ISO) */
  at: string;
}

/** 이만큼 지난 마음은 비운다 — 시차가 있는 커플도 같게 보이도록 «오늘 날짜»가 아니라 지난 시간으로 센다 */
const FRESH_MS = 24 * 60 * 60 * 1000;

/**
 * 지금 보여 줄 두 사람의 마음.
 * @param moods - 서버가 준 마음들(많아야 둘)
 * @param myId  - 내 사용자 id
 * @param now   - 지금
 * @returns 24시간이 지났거나 고르지 않았으면 null
 */
export function currentMoods(moods: CoupleMood[], myId: string | undefined, now: Date): { mine: Mood | null; partner: Mood | null } {
  const fresh = moods.filter((m) => now.getTime() - Date.parse(m.at) < FRESH_MS);
  return {
    mine: fresh.find((m) => m.userId === myId)?.mood ?? null,
    partner: fresh.find((m) => m.userId !== myId)?.mood ?? null,
  };
}
