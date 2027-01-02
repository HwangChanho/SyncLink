/**
 * widgetDataService — write today's events + due todos to a shared store
 * that the home-screen widgets can read in their own process.
 *
 * Why a separate service:
 *  - Widget extensions on iOS run in a different process than the host app.
 *    AsyncStorage (sqlite under the hood) is invisible to them. The standard
 *    bridge is an App Group + UserDefaults; we serialise our payload into
 *    that suite via a tiny native module.
 *  - On Android, the widget RemoteViews are also out-of-process. The
 *    `react-native-android-widget` package handles the bridge for us; we
 *    just call `requestWidgetUpdate` after writing to AsyncStorage so the
 *    next render reads the latest snapshot.
 *
 * Payload shape is intentionally tiny (events × N + todos × M, ~few KB) so
 * write/read across the IPC boundary stays cheap.
 *
 * Integration:
 *  - Call `refreshWidgetData()` after any of:
 *      • app foreground / login / data sync
 *      • event create/update/delete
 *      • todo create/update/complete
 *      • midnight rollover (a "today" boundary changed)
 *  - The function is idempotent and safe to call from background tasks.
 *
 * Sprint 19 TASK-1900.
 */

import { Platform, NativeModules } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { EventSummary } from '@/types/event';
import type { TodoSummary } from '@/types/todo';
import type { WidgetCouple, WidgetText } from '@/lib/widgetCouple';
import { CRAYON } from '@/constants/coupleTheme';

/** 일정 이름표의 최대 글자 수 */
const MAX_WHO_CHARS = 7;

/** Maximum events surfaced in the widget today section. Beyond this we
 *  collapse to "+N more". */
const MAX_TODAY_EVENTS = 6;
/** Maximum todos surfaced — same rationale. */
const MAX_WIDGET_TODOS = 4;
/** Window for the large widget's monthly grid — 6 weeks (42 cells) is the
 *  Naver/Apple calendar standard, covering current month plus leading/trailing
 *  days from neighbouring months. */
const MONTH_GRID_DAYS = 42;
/** Hard ceiling on emitted events to keep the IPC payload tiny. 여러 날 일정은 날마다 한 줄이라 넉넉히 잡는다 */
const MAX_GRID_EVENTS = 200;
/** 서버에 못 적은 위젯 누름을 다시 해 보는 기간(ms) */
const PENDING_KEEP_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Storage key used inside the App Group / SharedPreferences.
 *
 * v2 adds `done` on todos so the widget can render — and optimistically flip —
 * a checkbox. We keep writing v1 as well: a user who updates the app before the
 * OS refreshes the widget extension would otherwise see an empty widget until
 * the next reload.
 */
export const WIDGET_DATA_KEY    = 'synclink.widgetSnapshot.v1';
export const WIDGET_DATA_KEY_V2 = 'synclink.widgetSnapshot.v2';

/**
 * Toggles made **on the widget** that have not reached the server yet.
 *
 * iOS only. A WidgetKit App Intent runs inside the widget extension where no
 * JS (and no Supabase session) exists, so it appends here and the app drains
 * the queue on next launch. Android has no such queue — its widget click runs
 * in a headless JS task that can call the service directly.
 */
export const WIDGET_PENDING_TOGGLES_KEY = 'synclink.widgetPendingToggles.v1';

/** One optimistic toggle recorded by the widget. */
export interface WidgetPendingToggle {
  todoId: string;
  /** Desired completion state the user tapped for. */
  done:   boolean;
  /** ISO datetime of the tap — used to resolve ordering when several queue up. */
  at:     string;
}

/** Snapshot shape persisted to the shared store. Stable contract — bump v1 if you change. */
export interface WidgetSnapshot {
  /** ISO datetime when this snapshot was generated (for staleness checks). */
  generatedAt: string;
  /** Today's events, chronological. allDay first within each block. */
  events: WidgetEvent[];
  /** Pending todos due today or overdue. */
  todos:  WidgetTodo[];
  /** Counts before truncation so the widget can show "+N more" honestly. */
  totals: { events: number; todos: number };
  /** 둘의 날수·기념일·질문(2.0). null = 커플이 아직 없음 */
  couple: WidgetCouple | null;
  /** 위젯 고정 글(앱 언어) */
  text: WidgetText;
}

export interface WidgetEvent {
  id:        string;
  title:     string;
  startTime: string; // HH:MM (24h) or "" for all-day
  color:     string; // #RRGGBB
  /** ISO date the event occurs (YYYY-MM-DD). Used by the large widget to
   *  group events by weekday in its grid view. */
  dateKey:   string;
  /** 누구 일정인지 이름표에 쓸 글 — «나» 또는 상대 이름(길면 줄인 것). 모르면 ''(위젯은 색 점만 그린다) */
  who: string;
}

export interface WidgetTodo {
  id:       string;
  title:    string;
  /** Completion state. Always false today (only pending todos are emitted),
   *  but the widget needs the field to render a checkbox and to flip it
   *  optimistically after a tap. */
  done:     boolean;
  /** ISO date (YYYY-MM-DD) when the todo is due. Past dates → overdue. */
  dueDate:  string | null;
  overdue:  boolean;
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Reduce store data into a widget snapshot and persist it to the shared
 * store. Caller passes pre-loaded events/todos so this service stays
 * decoupled from store layout.
 *
 * @param allEvents  Full list of EventSummary the user has visibility on.
 * @param allTodos   Full list of TodoSummary the user has.
 * @param couple     둘의 자료(buildWidgetCouple). null = 커플이 아직 없음.
 * @param text       위젯 고정 글(buildWidgetText).
 * @param now        Override "now" for testing; defaults to new Date().
 */
export async function refreshWidgetData(
  allEvents: EventSummary[],
  allTodos: TodoSummary[],
  couple: WidgetCouple | null,
  text: WidgetText,
  now: Date = new Date(),
): Promise<void> {
  const snapshot = buildSnapshot(allEvents, allTodos, couple, text, now);
  const json = JSON.stringify(snapshot);

  // Always mirror to AsyncStorage so non-widget code paths (e.g. an
  // in-app "today summary" card) can read the same shape without a
  // platform branch. Both keys carry the same JSON — v2 is a superset of v1
  // (extra `done` field), so an old reader parsing v2 would still work; we
  // write both only so a not-yet-reloaded widget extension never sees a gap.
  await AsyncStorage.multiSet([
    [WIDGET_DATA_KEY, json],
    [WIDGET_DATA_KEY_V2, json],
  ]);

  if (Platform.OS === 'ios') {
    await writeIOSAppGroup(json);
  } else if (Platform.OS === 'android') {
    await writeAndroidWidget(json);
  }
}

// ─── Snapshot building ────────────────────────────────────────────────────────

/**
 * Project full event/todo lists into the trimmed widget shape.
 * Pure function — exported only for unit tests.
 */
export function buildSnapshot(
  allEvents: EventSummary[],
  allTodos:  TodoSummary[],
  couple:    WidgetCouple | null,
  text:      WidgetText,
  now:       Date,
): WidgetSnapshot {
  const todayKey = toDateKey(now);
  const todayStart = startOfDay(now);
  // Large widget shows a 6-week monthly grid. Grid starts at the Sunday on
  // or before the 1st of the current month, ends 42 days later. Events that
  // intersect that window are forwarded so the widget can render bars in
  // any visible cell.
  const monthFirst = new Date(now.getFullYear(), now.getMonth(), 1);
  const gridStart = startOfDay(monthFirst);
  gridStart.setDate(gridStart.getDate() - monthFirst.getDay());
  const gridEnd = endOfDay(new Date(gridStart.getTime()));
  gridEnd.setDate(gridStart.getDate() + MONTH_GRID_DAYS - 1);

  // Events whose [startAt, endAt] intersect the 6-week grid window.
  // 캘린더 저장소는 여러 날 일정을 날마다 한 번씩 담아 준다 → id 로 하나만 남긴다.
  const inWindow = [...new Map(allEvents.map((e) => [e.id, e])).values()]
    .filter((e) => e.startAt <= gridEnd && e.endAt >= gridStart)
    .sort((a, b) => {
      if (a.allDay !== b.allDay) return a.allDay ? -1 : 1;
      return a.startAt.getTime() - b.startAt.getTime();
    });

  // Subset that intersect TODAY specifically — used by both the small widget
  // and the large widget's right-side "today list".
  const todays = inWindow.filter((e) =>
    e.startAt <= endOfDay(now) && e.endAt >= todayStart,
  );

  // Pending todos: not done, due today or before.
  const pending = allTodos
    .filter((t) => !t.isCompleted)
    .filter((t) => {
      if (!t.dueDate) return false;
      const due = toDateKey(t.dueDate);
      return due <= todayKey;
    })
    .sort((a, b) => {
      const aDue = a.dueDate ? a.dueDate.getTime() : Infinity;
      const bDue = b.dueDate ? b.dueDate.getTime() : Infinity;
      return aDue - bDue;
    });

  // Emit events for the full 6-week grid window — Swift filters per family.
  // 여러 날 일정은 걸친 날마다 한 줄씩(위젯이 dateKey 로만 고른다). 둘째 날부터는 시작 시각을 비운다.
  // Capped at MAX_GRID_EVENTS to keep IPC payload tiny — 넘치면 오늘 것부터 남긴다.
  const rank = (key: string) => (key === todayKey ? '' : key);
  const eventsOut = inWindow
    .flatMap((e) => daysInGrid(e, gridStart, gridEnd).map((dateKey) => ({
      id:            e.id,
      title:         e.title,
      startTime:     e.allDay || dateKey !== toDateKey(e.startAt) ? '' : formatHM(e.startAt),
      // 앱 캘린더와 같은 규칙 — 코랄 = 나 · 하늘 = 상대
      color:         e.isOwn ? CRAYON.coral : CRAYON.sky,
      dateKey,
      // 실시간으로 들어온 일정에는 이름이 없다 → 상대 이름으로 채운다
      who: shortName((e.isOwn ? text.me : e.ownerNickname || couple?.partner) ?? ''),
    })))
    .sort((a, b) => rank(a.dateKey).localeCompare(rank(b.dateKey)))
    .slice(0, MAX_GRID_EVENTS);

  return {
    generatedAt: now.toISOString(),
    events: eventsOut,
    todos: pending.slice(0, MAX_WIDGET_TODOS).map((t) => ({
      id:      t.id,
      title:   t.title,
      done:    false,   // only pending todos are emitted; see `pending` filter above
      dueDate: t.dueDate ? toDateKey(t.dueDate) : null,
      overdue: t.dueDate ? toDateKey(t.dueDate) < todayKey : false,
    })),
    totals: { events: todays.length, todos: pending.length },
    couple,
    text,
  };
}

/** 이름표에 넣을 만큼만 — 긴 별명이 일정 제목을 밀어내지 않게 줄인다(이모지가 반으로 잘리지 않게 글자 단위로) */
function shortName(name: string): string {
  const chars = Array.from(name.trim());
  return chars.length > MAX_WHO_CHARS ? `${chars.slice(0, MAX_WHO_CHARS - 1).join('')}…` : chars.join('');
}

/**
 * 일정이 달력 격자 안에서 걸치는 날들(YYYY-MM-DD). 끝나는 날도 넣는다 — 앱 캘린더(eventStore)와 같은 규칙.
 * @param e         - 일정
 * @param gridStart - 격자 첫날 0시
 * @param gridEnd   - 격자 마지막 날 끝
 */
function daysInGrid(e: EventSummary, gridStart: Date, gridEnd: Date): string[] {
  const days: string[] = [];
  const day = startOfDay(e.startAt > gridStart ? e.startAt : gridStart);
  const last = e.endAt < gridEnd ? e.endAt : gridEnd;
  // setDate 로 하루씩 — 24시간을 더하면 서머타임 날에 어긋난다
  for (; day <= last; day.setDate(day.getDate() + 1)) days.push(toDateKey(day));
  return days;
}

/**
 * Drain toggles the **iOS widget** recorded while the app was closed.
 *
 * The widget extension cannot reach Supabase (no JS, no session), so an App
 * Intent appends to WIDGET_PENDING_TOGGLES_KEY in the shared App Group and we
 * reconcile here — on app launch / foreground.
 *
 * Ordering: if the same todo was toggled several times, only the **last** tap
 * wins. Tapping check→uncheck→check must not produce three writes.
 *
 * The queue is rewritten only after every `apply` settles, so a crash mid-sync
 * leaves the toggles queued. 실패한 누름은 7일까지 남겨 다음에 다시 하고, 그사이 위젯에서 새로 누른 것도 남긴다.
 *
 * @param apply Callback that persists one todo's completion to the server.
 * @returns number of todos actually reconciled.
 */
export async function drainWidgetPendingToggles(
  apply: (todoId: string, done: boolean) => Promise<void>,
): Promise<number> {
  const raw = await readPendingQueueRaw();
  if (!raw) return 0;

  let queue: WidgetPendingToggle[];
  try {
    queue = JSON.parse(raw) as WidgetPendingToggle[];
  } catch {
    // Corrupt payload is not worth retrying forever — drop it and move on.
    await clearPendingQueue();
    return 0;
  }
  if (!Array.isArray(queue) || queue.length === 0) {
    await clearPendingQueue();
    return 0;
  }

  // Last tap per todo wins.
  const latest = new Map<string, WidgetPendingToggle>();
  for (const t of queue) {
    if (!t?.todoId) continue;
    const prev = latest.get(t.todoId);
    if (!prev || t.at > prev.at) latest.set(t.todoId, t);
  }

  const keyOf = (t: WidgetPendingToggle) => `${t.todoId}|${t.at}`;
  const failed = new Set<string>();
  let applied = 0;
  for (const t of latest.values()) {
    try {
      await apply(t.todoId, t.done);
      applied++;
    } catch (err) {
      // One failure must not block the rest — 다음에 다시 한다(오프라인에서 누른 것이 사라지지 않게)
      failed.add(keyOf(t));
      console.warn('[widget] pending toggle failed:', t.todoId, err);
    }
  }

  // 서버에 적는 동안 위젯에서 또 눌렀을 수 있어 대기열을 다시 읽는다
  const seen = new Set(queue.filter((t) => t?.todoId).map(keyOf));
  const keepSince = new Date(Date.now() - PENDING_KEEP_MS).toISOString();
  const left = (await readPendingQueue()).filter((t) => (
    t?.todoId && (seen.has(keyOf(t)) ? failed.has(keyOf(t)) && t.at > keepSince : true)
  ));
  if (left.length > 0) await writePendingQueueRaw(JSON.stringify(left));
  else await clearPendingQueue();
  return applied;
}

/**
 * Read the snapshot the widgets render from.
 *
 * Prefers v2 and falls back to v1 so a widget process that starts up between
 * an app update and the first refreshWidgetData still finds data.
 */
export async function readWidgetSnapshot(): Promise<WidgetSnapshot | null> {
  for (const key of [WIDGET_DATA_KEY_V2, WIDGET_DATA_KEY]) {
    try {
      const raw = await AsyncStorage.getItem(key);
      if (raw) return JSON.parse(raw) as WidgetSnapshot;
    } catch {
      // Corrupt entry under one key shouldn't hide a good one under the other.
    }
  }
  return null;
}

/**
 * Flip one todo's `done` inside the stored snapshot and persist it.
 *
 * Android's widget click runs in a headless task that has no access to the
 * Zustand stores, so it cannot rebuild a full snapshot via refreshWidgetData.
 * Patching the stored copy is what makes the checkbox *stay* ticked across the
 * re-render Android triggers right after the tap — without it the widget would
 * redraw from stale data and appear to undo the tap.
 *
 * Server truth overwrites this on the next refreshWidgetData; at that point a
 * completed todo drops out of the list entirely (only pending ones are
 * emitted), which is the intended end state.
 *
 * @returns the patched snapshot, or null if there was nothing to patch.
 */
export async function patchWidgetSnapshotTodo(
  todoId: string,
  done: boolean,
): Promise<WidgetSnapshot | null> {
  const snapshot = await readWidgetSnapshot();
  if (!snapshot) return null;

  let changed = false;
  const todos = snapshot.todos.map((t) => {
    if (t.id !== todoId || t.done === done) return t;
    changed = true;
    return { ...t, done };
  });
  if (!changed) return snapshot;

  const patched: WidgetSnapshot = { ...snapshot, todos };
  const json = JSON.stringify(patched);
  await AsyncStorage.multiSet([
    [WIDGET_DATA_KEY, json],
    [WIDGET_DATA_KEY_V2, json],
  ]);
  return patched;
}

/**
 * Record a toggle that could not reach the server, for the app to replay.
 *
 * Built for iOS (whose widget extension has no session at all), but Android
 * uses it too whenever its headless task has no restored Supabase session or
 * is offline — otherwise that tap would be silently lost, which is worse than
 * a delayed sync because the widget already drew it as done.
 */
export async function enqueueWidgetPendingToggle(
  todoId: string,
  done: boolean,
  at: Date = new Date(),
): Promise<void> {
  const queue = await readPendingQueue();
  queue.push({ todoId, done, at: at.toISOString() });
  await writePendingQueueRaw(JSON.stringify(queue));
}

// MAX_TODAY_EVENTS exported so tests can reason about truncation policy.
export const _WIDGET_LIMITS = { MAX_TODAY_EVENTS, MAX_WIDGET_TODOS, MONTH_GRID_DAYS, MAX_GRID_EVENTS };

// ─── Platform bridges ─────────────────────────────────────────────────────────

/**
 * Write the snapshot JSON into the iOS App Group's UserDefaults so the
 * widget extension (which only sees that suite) can read it.
 *
 * Native module contract — implemented in `ios/SyncLinkWidget/Bridge`:
 *   AppGroupBridge.write(suiteName: String, key: String, value: String)
 *
 * If the module isn't installed yet (development builds before the widget
 * target is added), we fall back to AsyncStorage only — the in-app data
 * still works, just no widget refresh.
 */
/** App Group ID — must match the entitlement on both the app and widget targets. */
const IOS_APP_GROUP = 'group.io.synclink.app.widget';

interface AppGroupBridgeModule {
  write:  (suite: string, key: string, value: string) => Promise<void>;
  read?:  (suite: string, key: string) => Promise<string | null>;
  remove?: (suite: string, key: string) => Promise<void>;
}

/** The native module, or undefined in dev builds made before the widget target existed. */
function appGroupBridge(): AppGroupBridgeModule | undefined {
  return (NativeModules as { AppGroupBridge?: AppGroupBridgeModule }).AppGroupBridge;
}

/** App Group 에 값 하나를 쓴다(쓰면 iOS 위젯이 모두 다시 그려진다). 그림 위젯(widgetDrawingService)도 쓴다 */
export async function writeIOSAppGroupValue(key: string, value: string): Promise<void> {
  await appGroupBridge()?.write?.(IOS_APP_GROUP, key, value);
}

/** App Group 의 값을 지운다. ⚠️ 쓰기와 달리 위젯을 다시 그리지 않는다 — 다음 갱신 때 비워진다 */
export async function removeIOSAppGroup(key: string): Promise<void> {
  await appGroupBridge()?.remove?.(IOS_APP_GROUP, key);
}

async function writeIOSAppGroup(json: string): Promise<void> {
  const Bridge = appGroupBridge();
  if (!Bridge?.write) return;
  // Both keys, same reasoning as the AsyncStorage mirror: a widget extension
  // that hasn't reloaded yet may still be reading v1.
  await Bridge.write(IOS_APP_GROUP, WIDGET_DATA_KEY, json);
  await Bridge.write(IOS_APP_GROUP, WIDGET_DATA_KEY_V2, json);
}

// ─── Pending-toggle queue storage ─────────────────────────────────────────────
//
// 🔴 The queue lives in a different place on each platform, and getting this
// wrong makes taps vanish silently:
//   - iOS    : the App Intent runs in the widget extension, which cannot see
//              AsyncStorage at all. It writes to the App Group suite.
//   - Android: the headless JS task shares the app's AsyncStorage.
// Reading from the wrong store means the queue is never drained and the user's
// widget taps never reach the server.

async function readPendingQueueRaw(): Promise<string | null> {
  if (Platform.OS === 'ios') {
    const Bridge = appGroupBridge();
    if (!Bridge?.read) return null;
    return Bridge.read(IOS_APP_GROUP, WIDGET_PENDING_TOGGLES_KEY);
  }
  return AsyncStorage.getItem(WIDGET_PENDING_TOGGLES_KEY);
}

/** 대기열을 배열로 읽는다. 읽을 수 없으면 빈 배열(깨진 값이 새 누름을 막지 않게) */
async function readPendingQueue(): Promise<WidgetPendingToggle[]> {
  try {
    const parsed: unknown = JSON.parse((await readPendingQueueRaw()) ?? '[]');
    return Array.isArray(parsed) ? parsed as WidgetPendingToggle[] : [];
  } catch {
    return [];
  }
}

async function writePendingQueueRaw(json: string): Promise<void> {
  if (Platform.OS === 'ios') {
    const Bridge = appGroupBridge();
    if (!Bridge?.write) return;
    await Bridge.write(IOS_APP_GROUP, WIDGET_PENDING_TOGGLES_KEY, json);
    return;
  }
  await AsyncStorage.setItem(WIDGET_PENDING_TOGGLES_KEY, json);
}

async function clearPendingQueue(): Promise<void> {
  if (Platform.OS === 'ios') {
    const Bridge = appGroupBridge();
    if (!Bridge?.remove) return;
    await Bridge.remove(IOS_APP_GROUP, WIDGET_PENDING_TOGGLES_KEY);
    return;
  }
  await AsyncStorage.removeItem(WIDGET_PENDING_TOGGLES_KEY);
}

/**
 * Every widget name declared in app.json's react-native-android-widget config
 * that renders this snapshot(그림 위젯은 자료가 따로라 widgetDrawingService 가 갱신한다).
 *
 * ⚠️ Must stay in sync with app.json and with renderWidget's
 * NAME_TO_COMPONENT map. A name missing here means that widget keeps showing
 * stale data after a change — it renders fine, so nothing looks broken.
 */
const ANDROID_WIDGET_NAMES = [
  'SyncLinkWidget',         // 우리 둘
  'SyncLinkCalendarWidget', // 달력
  'SyncLinkCheckWidget',    // 할 일
] as const;

/**
 * Notify Android the widget data changed.
 *
 * 앱이 자료를 바꾸면 놓인 위젯을 바로 다시 그린다(안 부르면 OS 가 30분마다 깨울 때까지 옛것이다).
 */
async function writeAndroidWidget(_json: string): Promise<void> {
  // One widget type failing to refresh must not stop the others — a user who
  // only placed the calendar shouldn't lose updates because the check widget
  // has no instances.
  await Promise.all(ANDROID_WIDGET_NAMES.map(updateAndroidWidget));
}

/**
 * Android 위젯 한 종류를 다시 그린다(놓인 것이 없으면 아무 일도 없다).
 *
 * 🔴 무엇을 그릴지(renderWidget)를 꼭 넘겨야 한다 — 이름만 넘기면 라이브러리 안에서 조용히 실패해
 *    위젯이 30분에 한 번만 바뀐다(12-21 에 고침. 그전에는 늘 그랬다).
 */
export async function updateAndroidWidget(widgetName: string): Promise<void> {
  try {
    // 쓸 때 부른다 — iOS·웹 묶음에 짐이 되지 않게, 그리고 그리는 쪽이 이 파일을 다시 부르는 고리를 피하려고
    /* eslint-disable @typescript-eslint/no-require-imports */
    const { requestWidgetUpdate } = require('react-native-android-widget') as typeof import('react-native-android-widget');
    const { renderWidget } = require('@/widgets/renderWidget') as typeof import('@/widgets/renderWidget');
    /* eslint-enable @typescript-eslint/no-require-imports */
    await requestWidgetUpdate({ widgetName, renderWidget: async (info) => (await renderWidget(info))! });
  } catch (err) {
    console.warn('[widget] update failed:', widgetName, err);
  }
}

// ─── Date helpers ─────────────────────────────────────────────────────────────

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function startOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

function endOfDay(d: Date): Date {
  const x = new Date(d);
  x.setHours(23, 59, 59, 999);
  return x;
}

function formatHM(d: Date): string {
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}
