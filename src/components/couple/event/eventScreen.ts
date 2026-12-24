/** 일정 화면 두 개(app/event/create · app/event/[id])가 같이 쓰는 것 */
import { router } from 'expo-router';
import type { CoupleSummary } from '@/services/coupleService';
import { useCoupleStore } from '@/stores/coupleStore';

/** 화면을 닫는다 — 주소로 바로 들어와 돌아갈 곳이 없으면 캘린더로 */
export function leaveEventScreen(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)/calendar');
}

/**
 * 내 커플. 알림·주소로 바로 들어와 아직 못 읽었으면 지금 읽는다 —
 * 모르는 채 저장하면 상대에게 안 보이는 일정이 된다.
 * @returns 커플(시작 안 했으면 null)
 * @throws 서버를 못 읽었을 때
 */
export async function loadCouple(): Promise<CoupleSummary | null> {
  const { state, couple, refresh } = useCoupleStore.getState();
  if (state === 'ready') return couple;
  await refresh();
  const read = useCoupleStore.getState();
  if (read.state !== 'ready') throw new Error('couple_unreachable');
  return read.couple;
}
