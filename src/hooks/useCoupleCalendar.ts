/**
 * useCoupleCalendar — 둘의 캘린더 한 달 치 데이터 읽기(2.0).
 *
 * - 일정·할 일: 기존 eventStore·todoStore(홈 «오늘» 카드와 같은 값)에 이 달 범위를 읽어 넣는다.
 * - 직접 넣은 기념일·날마다 사진 한 장: 서버에서 읽어 이 훅이 들고 있는다.
 * 화면에 들어올 때마다, 달을 옮길 때마다, 앱이 앞으로 올 때 서버에서 다시 읽는다(상대가 넣고 고친 것이 보이게). 늦게 온 옛 달 응답은 버린다.
 */
import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { getViewRange } from '@/lib/calendarRange';
import { formatLocalDate } from '@/lib/coupleDays';
import type { MilestoneAnniversary } from '@/lib/coupleMilestones';
import { recall, remember } from '@/lib/spaceCache';
import { listCoupleAnniversaries } from '@/services/coupleAnniversaryService';
import { listDayCovers } from '@/services/couplePhotoService';
import { useEventStore } from '@/stores/eventStore';
import { useTodoStore } from '@/stores/todoStore';

/**
 * @param spaceId - 커플 공간 id
 * @param year    - 보는 달의 연도
 * @param month0  - 보는 달(0 = 1월)
 * @returns anniversaries(직접 넣은 기념일) · covers(날짜 → 사진 주소) · reload(다시 읽기)
 */
export function useCoupleCalendar(spaceId: string, year: number, month0: number) {
  const fetchEvents = useEventStore((s) => s.fetchEvents);
  const fetchTodos = useTodoStore((s) => s.fetchTodos);
  const [anniversaries, setAnniversaries] = useState<MilestoneAnniversary[]>(() => recall('anniversaries', spaceId) ?? []);
  const [covers, setCovers] = useState<Record<string, string | null>>(() => recall(`covers-${year}-${month0}`, spaceId) ?? {});
  /** 가장 최근 요청 번호 — 늦게 온 옛 달 응답이 새 달 사진을 덮지 않게 */
  const seq = useRef(0);

  const reload = useCallback(() => {
    const mine = ++seq.current;
    const first = new Date(year, month0, 1);
    const last = new Date(year, month0 + 1, 0, 23, 59, 59, 999);

    // 일정 — store 는 한 번 읽은 달을 다시 읽지 않는다 → force(상대가 바꾼 것은 실시간으로 오지 않는다)
    void fetchEvents(getViewRange(first, 'month'), { force: true });
    // 할 일 — 이 달 마감인 것(완료 포함: 날짜 카드에서 되돌릴 수 있게) · 내 것 + 커플 공간에 공유된 상대 것
    void fetchTodos({ contentType: 'todo', dueAfter: first, dueBefore: last, withSpaceId: spaceId });

    listCoupleAnniversaries(spaceId)
      .then((list) => { remember('anniversaries', spaceId, list); if (mine === seq.current) setAnniversaries(list); })
      .catch(() => { /* 기념일을 못 읽으면 100일·주년만 보인다 */ });
    listDayCovers(spaceId, formatLocalDate(first), formatLocalDate(last))
      .then((list) => {
        const byDay = Object.fromEntries(list.map((p) => [p.takenOn, p.url]));
        remember(`covers-${year}-${month0}`, spaceId, byDay);
        if (mine === seq.current) setCovers(byDay);
      })
      .catch(() => { if (mine === seq.current) setCovers({}); });
  }, [spaceId, year, month0, fetchEvents, fetchTodos]);

  // 이 탭을 보고 있는 동안만 — 다른 탭에 있으면 들어올 때 읽는다
  useFocusEffect(useCallback(() => {
    reload();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') reload(); });
    return () => sub.remove();
  }, [reload]));

  return { anniversaries, covers, reload };
}
