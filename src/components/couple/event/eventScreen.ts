/** 일정 화면 두 개(app/event/create · app/event/[id])가 같이 쓰는 것 */
import { router } from 'expo-router';
import type { CoupleSummary } from '@/services/coupleService';
import { useCoupleStore } from '@/stores/coupleStore';
import { useEventStore } from '@/stores/eventStore';
import type { Event } from '@/types';

/** 화면을 닫는다 — 주소로 바로 들어와 돌아갈 곳이 없으면 캘린더로 */
export function leaveEventScreen(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)/calendar');
}

/**
 * 저장한 일정을 달력에 바로 보인다(서버를 다시 읽기 전에도).
 * 반복 일정은 회차로 펼쳐야 해서 넣지 않는다 — 달력이 화면에 들어올 때 다시 읽는다.
 */
export function showSaved(event: Event): void {
  if (event.repeatType !== 'none') return;
  const { id, title, startAt, endAt, allDay, isOwn } = event;
  useEventStore.getState().upsertEvent({ id, title, startAt, endAt, allDay, isOwn, color: event.color ?? '' });
}

/**
 * 내 커플. 알림·주소로 바로 들어와 아직 못 읽었으면 지금 읽는다 —
 * 모르는 채 저장하면 상대에게 안 보이는 일정이 된다.
 * @param sharedWith - 여는 일정이 공유된 공간들. 지금 보고 있지 않은 상대와의 일정이면 그 상대로 바꾼다 —
 *   그대로 열면 «나만 보기»로 보이고, 고치면 두 상대에게 함께 공유된다(097)
 * @returns 커플(시작 안 했으면 null)
 * @throws 서버를 못 읽었을 때
 */
export async function loadCouple(sharedWith: readonly string[] = []): Promise<CoupleSummary | null> {
  if (useCoupleStore.getState().state !== 'ready') await useCoupleStore.getState().refresh();
  const { state, couple, couples, selectCouple } = useCoupleStore.getState();
  if (state !== 'ready') throw new Error('couple_unreachable');
  if (couple && sharedWith.includes(couple.spaceId)) return couple;
  const other = couples.find((c) => sharedWith.includes(c.spaceId));
  if (!other) return couple;
  await selectCouple(other.spaceId);
  return other;
}
