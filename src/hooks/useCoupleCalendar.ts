/**
 * useCoupleCalendar — 둘의 캘린더 데이터 읽기(2.0). 보는 달과 앞뒤 달까지 석 달을 함께 읽어, 넘기는 순간 바로 보인다.
 *
 * - 일정·할 일: 기존 eventStore·todoStore(홈 «오늘» 카드와 같은 값)에 읽어 넣는다.
 * - 직접 넣은 기념일·날마다 사진 한 장: 서버에서 읽어 이 훅이 들고 있는다.
 * 화면에 들어올 때마다, 달을 옮길 때마다, 앱이 앞으로 올 때 서버에서 다시 읽는다(상대가 넣고 고친 것이 보이게). 늦게 온 옛 달 응답은 버린다.
 */
import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { calendarWindow } from '@/lib/calendarRange';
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
 * @returns anniversaries(직접 넣은 기념일) · covers(날짜 → 사진 주소) · loading(이 달을 처음 읽는 중) · reload(다시 읽기)
 */
export function useCoupleCalendar(spaceId: string, year: number, month0: number) {
  const fetchEvents = useEventStore((s) => s.fetchEvents);
  const fetchTodos = useTodoStore((s) => s.fetchTodos);
  const [anniversaries, setAnniversaries] = useState<MilestoneAnniversary[]>(() => recall('anniversaries', spaceId) ?? []);
  const [covers, setCovers] = useState<Record<string, string | null>>(() => recall('covers', spaceId) ?? {});
  // 이미 읽은 달은 뒤에서 조용히 다시 읽는다 — 처음 읽는 달에만 도는 표시를 낸다
  const loading = useEventStore((s) => s.isFetching && !s.fetchedDateKeys.has(formatLocalDate(new Date(year, month0, 1))));
  /** 가장 최근 요청 번호 — 늦게 온 옛 달 응답이 새 달 사진을 덮지 않게 */
  const seq = useRef(0);

  const reload = useCallback(() => {
    const mine = ++seq.current;
    const range = calendarWindow(year, month0);

    // 일정 — store 는 한 번 읽은 달을 다시 읽지 않는다 → force(상대가 바꾼 것은 실시간으로 오지 않는다)
    void fetchEvents(range, { force: true });
    // 할 일 — 석 달 안에 마감인 것(완료 포함: 날짜 카드에서 되돌릴 수 있게) · 내 것 + 커플 공간에 공유된 상대 것
    void fetchTodos({ contentType: 'todo', dueAfter: range.start, dueBefore: range.end, withSpaceId: spaceId });

    listCoupleAnniversaries(spaceId)
      .then((list) => { remember('anniversaries', spaceId, list); if (mine === seq.current) setAnniversaries(list); })
      .catch(() => { /* 기념일을 못 읽으면 100일·주년만 보인다 */ });
    listDayCovers(spaceId, formatLocalDate(range.start), formatLocalDate(range.end))
      .then((list) => {
        const byDay = Object.fromEntries(list.map((p) => [p.takenOn, p.url]));
        remember('covers', spaceId, byDay);
        if (mine === seq.current) setCovers(byDay);
      })
      .catch(() => { /* 사진을 못 읽으면 앞서 읽은 것이 남는다 */ });
  }, [spaceId, year, month0, fetchEvents, fetchTodos]);

  // 이 탭을 보고 있는 동안만 — 다른 탭에 있으면 들어올 때 읽는다
  useFocusEffect(useCallback(() => {
    reload();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') reload(); });
    return () => sub.remove();
  }, [reload]));

  return { anniversaries, covers, loading, reload };
}
