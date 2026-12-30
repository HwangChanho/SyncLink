/**
 * useWidgetSync — keep the home-screen widget snapshot in lockstep with
 * the in-app event / todo stores.
 *
 * Strategy:
 *   1. Subscribe to eventStore and todoStore via Zustand's stable subscribe API.
 *      (2.0) 커플·질문 상태·로그인·언어도 함께 본다 — 위젯에 둘의 날수와 질문이 나온다.
 *   2. Whenever either bucket changes, schedule a debounced refresh
 *      (250 ms) so a burst of upserts during a sync only triggers one
 *      widget write.
 *   3. Also refresh on midnight rollover and on initial mount so the
 *      widget hydrates as soon as the user opens the app for the first
 *      time after install.
 *
 * No-op on web — the widget services bail out internally on Platform.web,
 * but skipping the subscription entirely saves a few cycles per render.
 *
 * Sprint 19 TASK-1900.
 */

import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { useEventStore } from '@/stores/eventStore';
import { useTodoStore } from '@/stores/todoStore';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';
import { autoMilestonesOf, loadAutoMilestones, pinnedOf, useMilestonePrefsStore } from '@/stores/milestonePrefsStore';
import { useWidgetCoupleStore } from '@/stores/widgetCoupleStore';
import i18n from '@/lib/i18n';
import { buildWidgetCouple, buildWidgetText, type WidgetCouple } from '@/lib/widgetCouple';
import { refreshWidgetData, drainWidgetPendingToggles, readWidgetSnapshot } from '@/services/widgetDataService';
import { clearWidgetDrawing, refreshWidgetDrawing } from '@/services/widgetDrawingService';
import { getTodos, setTodoCompletedFromWidget } from '@/services/todoService';
import type { TodoSummary } from '@/types/todo';

/** Debounce window — short enough to feel instant, long enough to coalesce sync bursts. */
const DEBOUNCE_MS = 250;
/** 할 일이 바뀐 뒤 «오늘까지 남은 할 일»을 다시 읽기까지 — 서버에 적히는 시간을 준다 */
const DUE_TODOS_DELAY_MS = 1000;

/**
 * Replay checkbox taps the widget could not send itself.
 *
 * iOS always lands here: a WidgetKit App Intent runs in the widget extension
 * with no JS and no Supabase session, so it can only queue. Android normally
 * writes directly from its headless task and only queues when that task has no
 * restored session or the device is offline.
 *
 * Runs before the first snapshot flush so the widget isn't briefly repainted
 * with pre-toggle server state.
 */
let replaying: Promise<void> | null = null;

/** 앱을 켤 때와 앞으로 올 때가 겹쳐도 한 번만 돌게 한다(같은 누름을 두 번 적지 않게) */
function replayWidgetToggles(): Promise<void> {
  replaying ??= replayQueue().finally(() => { replaying = null; });
  return replaying;
}

async function replayQueue(): Promise<void> {
  try {
    const applied = await drainWidgetPendingToggles(setTodoCompletedFromWidget);
    // Only refetch when something actually changed — the common case is an
    // empty queue, and a needless fetch on every launch is real latency.
    if (applied > 0) {
      // 둘의 할 일까지 읽는다 — 내 것만 읽으면 상대가 넣은 할 일이 화면에서 사라진다
      const spaceId = useCoupleStore.getState().couple?.spaceId;
      await useTodoStore.getState().fetchTodos({ contentType: 'todo', ...(spaceId && { withSpaceId: spaceId }) });
    }
  } catch (err) {
    // Never block widget sync (or app start) on queue replay.
    console.warn('[widget] replay failed:', err);
  }
}

/**
 * 지금 store 값으로 위젯의 «둘» 자료를 만든다.
 *
 * 앱을 막 켜서 커플·질문을 아직 못 읽었으면(오프라인 포함) 위젯에 있던 값을 그대로 둔다 —
 * 비우면 앱을 켤 때마다 위젯이 «시작하기»로 깜빡인다. 로그아웃했으면 비운다.
 * @returns 둘의 자료. 커플이 없거나 로그아웃이면 null
 */
async function currentWidgetCouple(): Promise<WidgetCouple | null> {
  const { user, isLoading } = useAuthStore.getState();
  if (!user && !isLoading) return null;
  const { couple, state } = useCoupleStore.getState();
  if (state === 'ready' && !couple) return null;

  const previous = (await readWidgetSnapshot())?.couple ?? null;
  if (state !== 'ready' || !couple) return previous;

  await loadAutoMilestones();
  const { anniversaries, question } = useWidgetCoupleStore.getState();
  const built = buildWidgetCouple(
    couple,
    user?.nickname,
    anniversaries?.spaceId === couple.spaceId ? anniversaries.list : [],
    question?.spaceId === couple.spaceId ? question.state : null,
    i18n.t.bind(i18n),
    new Date(),
    autoMilestonesOf(couple.spaceId),
    pinnedOf(couple.spaceId),
  );
  // 질문·직접 넣은 디데이를 아직 못 읽었으면 앞서 저장한 것을 둔다 — 같은 상대의 것일 때만
  if (previous?.spaceId !== built.spaceId) return built;
  return {
    ...built,
    question: built.question ?? previous.question,
    milestones: anniversaries?.spaceId === couple.spaceId ? built.milestones : previous.milestones,
  };
}

/**
 * 그림 위젯을 서버의 가장 새 그림에 맞춘다(앱이 꺼진 동안 조용한 푸시를 못 받았을 때의 뒷받침).
 * 커플을 아직 못 읽었으면 그대로 둔다 — 비우면 앱을 켤 때마다 그림이 깜빡인다.
 */
async function syncDrawing(): Promise<void> {
  const { user, isLoading } = useAuthStore.getState();
  const { couple, state } = useCoupleStore.getState();
  try {
    if ((!user && !isLoading) || (user && state === 'ready' && !couple)) await clearWidgetDrawing();
    else if (couple?.partner) await refreshWidgetDrawing(couple.spaceId, couple.partner.nickname);
  } catch (err) {
    console.warn('[widget] drawing sync failed:', err);
  }
}

/**
 * 위젯에 보일 할 일 — 서버에서 따로 읽은 «오늘까지 남은 것»에 앱이 들고 있는 값을 덮는다.
 * 앱 목록(todoStore)은 보고 있는 달·오늘 것만 담아 지난 할 일이 빠지고, 서버 값은 방금 누른 체크보다 늦다.
 */
function mergeTodos(due: TodoSummary[], fromStore: TodoSummary[]): TodoSummary[] {
  return [...new Map([...due, ...fromStore].map((t) => [t.id, t])).values()];
}

export function useWidgetSync(): void {
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (Platform.OS === 'web') return;

    /** 오늘까지 남은 할 일(내 것 + 둘의 것) — 위젯 전용 */
    let dueTodos: TodoSummary[] = [];
    let dueTimer: ReturnType<typeof setTimeout> | null = null;
    /** 늦게 온 옛 응답이 새 값을 덮지 않게(로그아웃 포함) */
    let dueSeq = 0;

    /**
     * Pull the latest events + todos from both stores and write the snapshot.
     * Reads via getState() so we don't subscribe to deep state shape — we
     * just want a fresh view at the moment the debounce fires.
     */
    const flush = () => {
      const events = Object.values(useEventStore.getState().eventsByDate).flat();
      const todos  = mergeTodos(dueTodos, useTodoStore.getState().todos ?? []);
      const text = buildWidgetText(i18n.t.bind(i18n), i18n.language);
      void currentWidgetCouple()
        .then((couple) => refreshWidgetData(events, todos, couple, text))
        .catch((err) => console.warn('[widget] refresh failed:', err));
    };

    /** Schedule (or reschedule) a flush — coalesces neighbouring updates. */
    const scheduleFlush = () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(flush, DEBOUNCE_MS);
    };

    /** 오늘까지 남은 할 일을 다시 읽고 위젯을 맞춘다. 못 읽으면 앞서 읽은 값을 쓴다 */
    const loadDueTodos = async () => {
      const mine = ++dueSeq;
      if (!useAuthStore.getState().user) {
        dueTodos = [];
      } else {
        const spaceId = useCoupleStore.getState().couple?.spaceId;
        try {
          const list = await getTodos({
            contentType: 'todo',
            isCompleted: false,
            dueBefore: new Date(),
            ...(spaceId && { withSpaceId: spaceId }),
          });
          if (mine !== dueSeq) return;
          dueTodos = list;
        } catch (err) {
          console.warn('[widget] due todos failed:', err);
        }
      }
      scheduleFlush();
    };

    // Drain anything the widget queued while the app was closed, then hydrate.
    // scheduleFlush() is called regardless of replay outcome so a failed replay
    // can't leave the widget showing nothing.
    void replayWidgetToggles().finally(loadDueTodos);

    const unsubEvents = useEventStore.subscribe(scheduleFlush);
    const unsubTodos  = useTodoStore.subscribe((now, before) => {
      if (now.todos === before.todos) return;
      scheduleFlush();
      if (dueTimer) clearTimeout(dueTimer);
      dueTimer = setTimeout(() => { void loadDueTodos(); }, DUE_TODOS_DELAY_MS);
    });
    const unsubCouple = useCoupleStore.subscribe(scheduleFlush);
    const unsubCoupleData = useWidgetCoupleStore.subscribe(scheduleFlush);
    const unsubPrefs = useMilestonePrefsStore.subscribe(scheduleFlush);
    const unsubAuth = useAuthStore.subscribe(scheduleFlush);

    // 그림 — 커플·로그인이 바뀌거나 앱이 앞으로 올 때만 서버에 묻는다
    void syncDrawing();
    const unsubDrawing = useCoupleStore.subscribe((now, before) => {
      if (now.couple !== before.couple || now.state !== before.state) void syncDrawing();
      if (now.couple?.spaceId !== before.couple?.spaceId) {
        dueTodos = []; // 앞 상대와의 할 일 — 새로 읽지 못해도(오프라인) 다른 상대 위젯에 남기지 않는다
        void loadDueTodos();
      }
    });
    const unsubDrawingAuth = useAuthStore.subscribe((now, before) => {
      if (now.user?.id === before.user?.id) return;
      void syncDrawing();
      void loadDueTodos();
    });
    const appState = AppState.addEventListener('change', (next) => {
      if (next !== 'active') return;
      void syncDrawing();
      void replayWidgetToggles().finally(loadDueTodos);
    });
    i18n.on('languageChanged', scheduleFlush);

    // Midnight rollover — "today" semantics changed, so the widget must
    // recompute even if no event/todo data moved. We tick every minute and
    // detect a date change via the day-of-month delta.
    let lastDay = new Date().getDate();
    const midnightTimer = setInterval(() => {
      const now = new Date();
      if (now.getDate() !== lastDay) {
        lastDay = now.getDate();
        void loadDueTodos();
      }
    }, 60_000);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (dueTimer) clearTimeout(dueTimer);
      clearInterval(midnightTimer);
      unsubEvents();
      unsubTodos();
      unsubCouple();
      unsubCoupleData();
      unsubPrefs();
      unsubAuth();
      unsubDrawing();
      unsubDrawingAuth();
      appState.remove();
      i18n.off('languageChanged', scheduleFlush);
    };
  }, []);
}
