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
import { useWidgetCoupleStore } from '@/stores/widgetCoupleStore';
import i18n from '@/lib/i18n';
import { buildWidgetCouple, buildWidgetText, type WidgetCouple } from '@/lib/widgetCouple';
import { refreshWidgetData, drainWidgetPendingToggles, readWidgetSnapshot } from '@/services/widgetDataService';
import { clearWidgetDrawing, refreshWidgetDrawing } from '@/services/widgetDrawingService';
import { toggleTodoComplete } from '@/services/todoService';

/** Debounce window — short enough to feel instant, long enough to coalesce sync bursts. */
const DEBOUNCE_MS = 250;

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
async function replayWidgetToggles(): Promise<void> {
  try {
    const applied = await drainWidgetPendingToggles(
      (todoId, done) => toggleTodoComplete(todoId, done).then(() => undefined),
    );
    // Only refetch when something actually changed — the common case is an
    // empty queue, and a needless fetch on every launch is real latency.
    if (applied > 0) await useTodoStore.getState().fetchTodos();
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

  const { anniversaries, question } = useWidgetCoupleStore.getState();
  const built = buildWidgetCouple(
    couple,
    user?.nickname,
    anniversaries?.spaceId === couple.spaceId ? anniversaries.list : [],
    question?.spaceId === couple.spaceId ? question.state : null,
    i18n.t.bind(i18n),
  );
  return built.question ? built : { ...built, question: previous?.question ?? null };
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

export function useWidgetSync(): void {
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (Platform.OS === 'web') return;

    /**
     * Pull the latest events + todos from both stores and write the snapshot.
     * Reads via getState() so we don't subscribe to deep state shape — we
     * just want a fresh view at the moment the debounce fires.
     */
    const flush = () => {
      const events = Object.values(useEventStore.getState().eventsByDate).flat();
      const todos  = useTodoStore.getState().todos ?? [];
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

    // Drain anything the widget queued while the app was closed, then hydrate.
    // scheduleFlush() is called regardless of replay outcome so a failed replay
    // can't leave the widget showing nothing.
    void replayWidgetToggles().finally(scheduleFlush);

    const unsubEvents = useEventStore.subscribe(scheduleFlush);
    const unsubTodos  = useTodoStore.subscribe(scheduleFlush);
    const unsubCouple = useCoupleStore.subscribe(scheduleFlush);
    const unsubCoupleData = useWidgetCoupleStore.subscribe(scheduleFlush);
    const unsubAuth = useAuthStore.subscribe(scheduleFlush);

    // 그림 — 커플·로그인이 바뀌거나 앱이 앞으로 올 때만 서버에 묻는다
    void syncDrawing();
    const unsubDrawing = useCoupleStore.subscribe((now, before) => {
      if (now.couple !== before.couple || now.state !== before.state) void syncDrawing();
    });
    const unsubDrawingAuth = useAuthStore.subscribe((now, before) => {
      if (now.user?.id !== before.user?.id) void syncDrawing();
    });
    const appState = AppState.addEventListener('change', (next) => {
      if (next === 'active') void syncDrawing();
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
        flush();
      }
    }, 60_000);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      clearInterval(midnightTimer);
      unsubEvents();
      unsubTodos();
      unsubCouple();
      unsubCoupleData();
      unsubAuth();
      unsubDrawing();
      unsubDrawingAuth();
      appState.remove();
      i18n.off('languageChanged', scheduleFlush);
    };
  }, []);
}
