/**
 * Reminder service — manages per-event, per-user reminder rows.
 *
 * Each event can have multiple reminders at different time offsets
 * (e.g., 10 min before AND 1 hour before).  This service is the sole
 * layer allowed to touch the `event_reminders` table and schedule /
 * cancel local notifications.
 *
 * Architecture note: components never call Supabase or
 * expo-notifications directly — they always go through this service.
 *
 * DB table: `event_reminders` (migration 009_event_reminders.sql)
 */

import { Platform } from 'react-native';
import * as ExpoNotifications from 'expo-notifications';
import { supabase } from '@/lib/supabase';
import { logError } from '@/lib/errorLogger';
import { t } from '@/lib/i18n';
import { expandRecurrence, splitOccurrenceId } from '@/lib/recurrence';
import {
  scheduleEventReminder,
  cancelNotification,
} from '@/services/notificationService';
import type { TFunction } from 'i18next';
import type { Event, EventSummary } from '@/types';

// ─── Types ────────────────────────────────────────────────────────────────────

/**
 * Allowed preset values (in minutes before event start).
 *   5   → 5 minutes before
 *   10  → 10 minutes before
 *   30  → 30 minutes before
 *   60  → 1 hour before
 *   1440 → 1 day before
 */
export type ReminderPreset = 5 | 10 | 30 | 60 | 1440;

/** Ordered list of available preset values shown in the picker UI. */
export const REMINDER_PRESETS: ReminderPreset[] = [5, 10, 30, 60, 1440];

/**
 * A single reminder row returned from Supabase.
 * Mirrors the `event_reminders` table shape.
 */
export interface EventReminder {
  /** UUID primary key. */
  id: string;
  /** Foreign key → events.id */
  eventId: string;
  /** Foreign key → users.id */
  userId: string;
  /** Minutes before event start at which the notification fires. */
  minutesBefore: number;
  /** Expo Notifications identifier — null until the notification is scheduled. */
  notifId: string | null;
  /** Row creation timestamp. */
  createdAt: Date;
}

// ─── Internal helpers ─────────────────────────────────────────────────────────

/** Shape of a raw row coming back from Supabase (snake_case). */
interface ReminderRow {
  id: string;
  event_id: string;
  user_id: string;
  minutes_before: number;
  notif_id: string | null;
  created_at: string;
}

/**
 * Convert a Supabase `event_reminders` row to the internal `EventReminder` shape.
 *
 * @param row - Raw database row
 * @returns Camel-cased EventReminder
 */
function toReminder(row: ReminderRow): EventReminder {
  return {
    id:            row.id,
    eventId:       row.event_id,
    userId:        row.user_id,
    minutesBefore: row.minutes_before,
    notifId:       row.notif_id,
    createdAt:     new Date(row.created_at),
  };
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Return a human-readable label for a reminder offset.
 *
 * Converts a raw minute count to a localized string such as:
 *   "5분 전", "1시간 전", "1일 전"
 *
 * Uses react-i18next translation keys from the `reminder` namespace.
 * Keys expected in locales: `reminder.minutes_before`, `reminder.hours_before`,
 * `reminder.days_before` — all accept a `count` interpolation variable.
 *
 * @param minutes - Offset in minutes (must be > 0)
 * @param t       - react-i18next translation function
 * @returns Localized label string
 */
export function presetLabel(minutes: number, t: TFunction): string {
  if (minutes < 60) {
    return t('reminder.minutes_before', { count: minutes });
  }
  if (minutes < 1440) {
    return t('reminder.hours_before', { count: minutes / 60 });
  }
  return t('reminder.days_before', { count: minutes / 1440 });
}

/**
 * Fetch all reminders for a given event (for the current user).
 *
 * Called when the edit screen loads to pre-populate the ReminderPicker.
 *
 * @param eventId - UUID of the event
 * @returns Array of EventReminder objects (may be empty)
 * @throws Error if the Supabase query fails
 */
export async function getReminders(eventId: string): Promise<EventReminder[]> {
  const { data, error } = await (supabase as any)
    .from('event_reminders')
    .select('*')
    .eq('event_id', eventId)
    .order('minutes_before', { ascending: true });

  if (error) throw error;
  return ((data as ReminderRow[]) ?? []).map(toReminder);
}

/**
 * Add a single reminder for an event and schedule the local notification.
 *
 * Flow:
 *  1. Verify the user is logged in.
 *  2. INSERT a row into `event_reminders`.
 *  3. If `eventStartAt` is provided and the trigger time is in the future,
 *     schedule a local notification and store the notification ID back in
 *     the DB row.
 *
 * @param eventId       - UUID of the target event
 * @param minutesBefore - How many minutes before event start to notify
 * @param eventTitle    - Event title (used as the notification title)
 * @param eventStartAt  - Event start time (used to compute trigger time)
 * @returns The newly created EventReminder
 * @throws Error if not authenticated or insert fails
 */
export async function addReminder(
  eventId: string,
  minutesBefore: number,
  eventTitle: string,
  eventStartAt: Date,
): Promise<EventReminder> {
  // Ensure the user is logged in
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) throw new Error('로그인이 필요합니다.');

  // Insert the reminder row (notif_id will be updated after scheduling)
  const { data: inserted, error: insertError } = await (supabase as any)
    .from('event_reminders')
    .insert({
      event_id:       eventId,
      user_id:        user.id,
      minutes_before: minutesBefore,
    })
    .select()
    .single() as { data: ReminderRow | null; error: Error | null };

  if (insertError || !inserted) {
    throw insertError ?? new Error('리마인더 추가에 실패했습니다.');
  }

  // Schedule local notification if the trigger time is still in the future
  const triggerAt = new Date(eventStartAt.getTime() - minutesBefore * 60 * 1000);
  if (triggerAt > new Date()) {
    try {
      const notifId = await scheduleEventReminder(
        eventId,
        eventTitle,
        presetLabel(minutesBefore, t),
        triggerAt,
      );

      // Persist the notification ID so we can cancel it later
      await (supabase as any)
        .from('event_reminders')
        .update({ notif_id: notifId })
        .eq('id', inserted.id);

      inserted.notif_id = notifId;
    } catch {
      // Non-fatal: DB row exists; notification scheduling may fail on web / simulator
    }
  }

  return toReminder(inserted);
}

/**
 * Remove a single reminder and cancel its scheduled notification.
 *
 * @param reminderId - UUID of the `event_reminders` row to delete
 * @param notifId    - Expo notification ID to cancel (may be null)
 * @throws Error if the delete fails
 */
export async function removeReminder(
  reminderId: string,
  notifId: string | null,
): Promise<void> {
  // Cancel the scheduled notification first (best-effort)
  if (notifId) {
    try {
      await cancelNotification(notifId);
    } catch {
      // Non-fatal — the notification may have already fired or been dismissed
    }
  }

  const { error } = await (supabase as any)
    .from('event_reminders')
    .delete()
    .eq('id', reminderId);

  if (error) throw error;
}

/**
 * Replace all reminders for an event with a new set of minute offsets.
 *
 * Atomic replacement strategy:
 *  1. Cancel and delete ALL existing reminders for the event.
 *  2. Insert new rows for each minute value in `minutesList`.
 *
 * Suitable for the edit screen where the user may reorder, add, or
 * remove reminders and then saves the whole event in one go.
 *
 * @param eventId      - UUID of the target event
 * @param minutesList  - New list of minute offsets (may be empty to clear all)
 * @param eventTitle   - Event title (for notification body)
 * @param eventStartAt - Event start time (for computing trigger times)
 * @returns Array of newly created EventReminder objects
 * @throws Error if the user is not authenticated or any DB call fails
 */
export async function updateReminders(
  eventId: string,
  minutesList: number[],
  eventTitle: string,
  eventStartAt: Date,
): Promise<EventReminder[]> {
  try {
    // Step 1: fetch and cancel existing reminders
    const existing = await getReminders(eventId);

    // Cancel all scheduled notifications concurrently (best-effort)
    await Promise.all(
      existing
        .filter((r) => r.notifId !== null)
        .map((r) => cancelNotification(r.notifId!).catch(() => {})),
    );

    // Delete all existing rows for this event
    const { error: deleteError } = await (supabase as any)
      .from('event_reminders')
      .delete()
      .eq('event_id', eventId);

    if (deleteError) throw deleteError;

    // Step 2: insert new reminders (deduplicating minute values)
    const uniqueMinutes = [...new Set(minutesList)];
    const results = await Promise.all(
      uniqueMinutes.map((minutes) =>
        addReminder(eventId, minutes, eventTitle, eventStartAt),
      ),
    );

    return results;
  } catch (err) {
    // 리마인더 업데이트 실패 — DELETE 단계/INSERT 단계/권한 어느 쪽인지 details로 확인
    await logError({
      context: 'reminder.update',
      error:   err,
      details: {
        eventId,
        minutesCount: minutesList.length,
      },
    });
    throw err;
  }
}

// ─── 기기 알림 맞추기(2.0) ────────────────────────────────────────────────────

/** 이만큼 앞의 알림까지만 미리 걸어 둔다(앱을 다시 열 때마다 이어서 건다) */
const SYNC_DAYS = 30;
/** iOS 는 앱마다 예약 알림을 64개까지만 받는다 — 가까운 것부터 */
const MAX_SCHEDULED = 60;

/** 하루 종일 일정의 알림 기준 — 그날 아침 9시. 0시로 세면 «10분 전»이 전날 밤 11시 50분에 울린다 */
const ALL_DAY_HOUR = 9;

/** 알림을 세는 기준 시각: 시각이 있으면 시작, 하루 종일이면 그날 아침 9시 */
function reminderBase(startAt: Date, allDay: boolean): Date {
  if (!allDay) return startAt;
  const base = new Date(startAt);
  base.setHours(ALL_DAY_HOUR, 0, 0, 0);
  return base;
}

/** 알림 행 + 그 일정에서 필요한 것 */
export interface ReminderWithEvent {
  minutes_before: number;
  events: {
    id: string;
    title: string;
    start_at: string;
    end_at: string;
    all_day: boolean;
    repeat_type: string | null;
    repeat_weekdays: number[] | null;
    repeat_until: string | null;
  } | null;
}

/** 울려야 할 알림 하나 */
export interface ReminderAlarm {
  eventId: string;
  title: string;
  minutesBefore: number;
  /** 울릴 때(ms) */
  at: number;
}

/**
 * 앞으로 울려야 할 알림을 가까운 순으로 늘어놓는다. 반복 일정은 회차마다 하나씩.
 * @param rows - 내 알림 행(일정 포함)
 * @param now  - 지금
 */
export function upcomingAlarms(rows: ReminderWithEvent[], now: Date): ReminderAlarm[] {
  const until = new Date(now.getTime() + SYNC_DAYS * 24 * 60 * 60 * 1000);
  const alarms: ReminderAlarm[] = [];
  for (const { minutes_before: minutesBefore, events: e } of rows) {
    if (!e) continue;
    const summary: EventSummary = {
      id: e.id, title: e.title, startAt: new Date(e.start_at), endAt: new Date(e.end_at),
      allDay: e.all_day, color: '', isOwn: true,
      repeatType: e.repeat_type, repeatWeekdays: e.repeat_weekdays,
      repeatUntil: e.repeat_until ? new Date(e.repeat_until) : null,
    };
    // 하루 전 알림은 30일 뒤 회차보다 먼저 울린다 — 찾는 범위를 그만큼 넓힌다
    const rangeEnd = new Date(until.getTime() + minutesBefore * 60_000);
    for (const occurrence of expandRecurrence(summary, now, rangeEnd)) {
      const at = reminderBase(occurrence.startAt, e.all_day).getTime() - minutesBefore * 60_000;
      if (at <= now.getTime() || at > until.getTime()) continue;
      alarms.push({ eventId: splitOccurrenceId(occurrence.id).eventId, title: e.title, minutesBefore, at });
    }
  }
  return alarms.sort((a, b) => a.at - b.at).slice(0, MAX_SCHEDULED);
}

/**
 * 기기에 걸린 일정 알림을 서버의 지금 일정과 맞춘다 — 틀린 것은 빼고 빠진 것은 건다.
 *
 * 왜: 상대도 일정을 옮기고 지울 수 있다(088). 알림은 기기마다 걸려 있어, 맞추지 않으면 옛 시각에 울리거나
 *     지운 일정이 울린다. 반복 일정도 첫 회만 걸리던 것을 여기서 다음 회차까지 건다.
 * 언제: 앱을 켤 때 · 앱으로 돌아올 때 · 일정을 저장한 뒤. 웹은 기기 알림이 없어 아무것도 하지 않는다.
 */
export async function syncReminderSchedule(): Promise<void> {
  if (Platform.OS === 'web') return;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 조인 결과 타입은 아래에서 좁힌다
  const { data, error } = await (supabase as any)
    .from('event_reminders')
    .select('minutes_before, events(id, title, start_at, end_at, all_day, repeat_type, repeat_weekdays, repeat_until)') as
      { data: ReminderWithEvent[] | null; error: Error | null };
  if (error) throw error;

  /** 같은 일정·같은 때·같은 제목이면 이미 맞게 걸린 것 */
  const keyOf = (eventId: unknown, at: unknown, title: unknown) => `${String(eventId)}|${String(at)}|${String(title)}`;
  const missing = new Map(upcomingAlarms(data ?? [], new Date()).map((a) => [keyOf(a.eventId, a.at, a.title), a]));

  const scheduled = await ExpoNotifications.getAllScheduledNotificationsAsync();
  for (const { identifier, content } of scheduled) {
    if (content.data?.['type'] !== 'event_reminder') continue;
    // 목록에 있으면 남기고(두 번 걸린 것은 하나만), 없으면 뺀다
    if (!missing.delete(keyOf(content.data['eventId'], content.data['at'], content.title))) {
      await cancelNotification(identifier);
    }
  }
  for (const a of missing.values()) {
    await scheduleEventReminder(a.eventId, a.title, presetLabel(a.minutesBefore, t), new Date(a.at));
  }
}

/**
 * 일정 화면의 저장 — 내 알림을 고른 대로 바꾸고 기기 예약까지 맞춘다.
 * 실패해도 던지지 않는다: 일정은 이미 저장됐는데 «저장 실패»로 보이면 같은 일정을 또 만들게 된다(기록만).
 * @param event   - 방금 저장한 일정(반복이면 첫 회)
 * @param minutes - 몇 분 전에 알릴지(비면 알림 없음)
 */
export async function saveEventReminders(
  event: Pick<Event, 'id' | 'title' | 'startAt' | 'allDay'>,
  minutes: number[],
): Promise<void> {
  try {
    await updateReminders(event.id, minutes, event.title, reminderBase(event.startAt, event.allDay));
    await syncReminderSchedule();
  } catch (error) {
    void logError({ context: 'reminder.save', error, details: { eventId: event.id } });
  }
}
