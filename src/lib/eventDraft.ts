/**
 * eventDraft — 일정 화면(만들기·보기/고치기 공용)의 입력값과 그 계산.
 *
 * 화면은 이 값을 그리기만 하고, 시각 맞추기·반복 해석·저장 모양 바꾸기는 모두 여기서 한다(시험하기 쉽게 순수 함수만).
 *
 * 반복의 요일: 화면에는 «매주» 하나만 두고 요일을 켜고 끈다.
 *   weekdays = null → 시작하는 날의 요일을 따른다(DB 'weekly')
 *   weekdays = [1,3] → 월·수(DB 'custom_weekly' + repeat_weekdays)
 */
import { coveredDays, parseLocalDate } from '@/lib/coupleDays';
import { pickedColor } from '@/lib/eventColor';
import type { CreateEventInput, Event, RepeatType } from '@/types';

/** 화면에서 고르는 반복 — «요일별»은 «매주» 안의 요일로 합쳤다 */
export type RepeatChoice = Exclude<RepeatType, 'custom_weekly'>;

export interface EventDraft {
  title: string;
  allDay: boolean;
  startAt: Date;
  /** 하루 종일이면 마지막 날의 23:59:59 */
  endAt: Date;
  repeat: RepeatChoice;
  /** 0=일 … 6=토. null = 시작하는 날의 요일 하나 */
  weekdays: number[] | null;
  location: string;
  memo: string;
  /** 몇 분 전에 알릴지(여러 개) — 내 기기에만 */
  reminders: number[];
  /** 나만 보기(상대에게 공유하지 않음) */
  onlyMe: boolean;
  /** 고른 색(eventColor). null = 넣은 사람 색 */
  color: string | null;
}

/** 만들기 화면 주소로 받는 값 — 캘린더(date) · 할 일 «일정으로 바꾸기»(date·memo·onlyMe) · 자연어 «고치기»(나머지, NLInputBar.buildPrefillParams) */
export interface EventCreateParams {
  date?: string | undefined;
  title?: string | undefined;
  startAt?: string | undefined;
  endAt?: string | undefined;
  location?: string | undefined;
  allDay?: string | undefined;
  repeatType?: string | undefined;
  repeatWeekdays?: string | undefined;
  memo?: string | undefined;
  onlyMe?: string | undefined;
}

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const REPEATS: readonly RepeatChoice[] = ['none', 'daily', 'weekly', 'monthly', 'yearly'];

/** ISO 글 → Date. 없거나 틀리면 null */
function parseIso(value: string | undefined): Date | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** 그날 0시 */
function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** 그날 23:59:59 */
function endOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59);
}

/** 하루 종일이면 시작 0시 · 끝 23:59:59 로 맞춘다 */
function normalize(draft: EventDraft): EventDraft {
  if (!draft.allDay) return draft;
  return { ...draft, startAt: startOfDay(draft.startAt), endAt: endOfDay(draft.endAt) };
}

/** DB 반복 값 → 화면 값 */
function toChoice(type: string | undefined, days: number[]): Pick<EventDraft, 'repeat' | 'weekdays'> {
  if (type === 'custom_weekly') return { repeat: 'weekly', weekdays: days.length > 0 ? days : null };
  const repeat = REPEATS.find((r) => r === type) ?? 'none';
  return { repeat, weekdays: null };
}

/**
 * 새 일정의 처음 값. 시각을 안 받으면 고른 날(없으면 오늘)의 «다음 30분»부터 한 시간.
 * @param params    - 주소로 받은 값
 * @param reminders - 처음 켜 둘 알림(분)
 * @param now       - 지금(시험용)
 */
export function newDraft(params: EventCreateParams, reminders: number[], now = new Date()): EventDraft {
  let startAt = parseIso(params.startAt);
  if (!startAt) {
    startAt = (params.date ? parseLocalDate(params.date) : null) ?? startOfDay(now);
    // 23:30 뒤에는 24시가 되어 다음 날로 넘어간다 — 고른 날을 지키려고 23:30 에서 멈춘다
    const slot = Math.min(now.getHours() * 2 + (now.getMinutes() < 30 ? 1 : 2), 47);
    startAt.setHours(0, slot * 30, 0, 0);
  }
  const given = parseIso(params.endAt);
  const endAt = given && given > startAt ? given : new Date(startAt.getTime() + HOUR_MS);
  const days = (params.repeatWeekdays ?? '').split(',').filter(Boolean).map(Number).filter((n) => n >= 0 && n <= 6);
  return normalize({
    title: params.title ?? '',
    allDay: params.allDay === 'true',
    startAt,
    endAt,
    ...toChoice(params.repeatType, days),
    location: params.location ?? '',
    memo: params.memo ?? '',
    reminders,
    onlyMe: params.onlyMe === 'true',
    color: null,
  });
}

/**
 * 저장된 일정 → 화면 값.
 * @param event      - DB 에서 읽은 일정
 * @param occurrence - 반복 일정에서 누른 회차의 날짜('YYYY-MM-DD'). 그날로 보여 준다(첫 회 날짜가 아니라)
 * @param reminders  - 내 알림(분)
 * @param onlyMe     - 상대에게 공유하지 않은 일정인가
 */
export function draftFromEvent(event: Event, occurrence: string | null, reminders: number[], onlyMe: boolean): EventDraft {
  const day = occurrence ? parseLocalDate(occurrence) : null;
  const startAt = new Date(event.startAt);
  if (day) startAt.setFullYear(day.getFullYear(), day.getMonth(), day.getDate());
  return normalize({
    title: event.title,
    allDay: event.allDay,
    startAt,
    endAt: new Date(startAt.getTime() + (event.endAt.getTime() - event.startAt.getTime())),
    ...toChoice(event.repeatType, event.repeatWeekdays ?? []),
    location: event.location ?? '',
    memo: event.description ?? '',
    reminders,
    onlyMe,
    color: pickedColor(event.color),
  });
}

/** 시작을 옮긴다 — 길이는 그대로 두고 끝도 같이 옮긴다. 켜 둔 요일도 새 요일로 바꾼다 */
export function withStart(draft: EventDraft, startAt: Date): EventDraft {
  const from = draft.startAt.getDay();
  const to = startAt.getDay();
  const weekdays = draft.weekdays && from !== to && draft.weekdays.includes(from)
    ? [...new Set([...draft.weekdays.filter((d) => d !== from), to])].sort()
    : draft.weekdays;
  const endAt = new Date(startAt.getTime() + (draft.endAt.getTime() - draft.startAt.getTime()));
  return normalize({ ...draft, startAt, endAt, weekdays });
}

/** 끝을 옮긴다 — 시작보다 앞이면 시작을 끝 한 시간 전(하루 종일은 같은 날)으로 당긴다 */
export function withEnd(draft: EventDraft, endAt: Date): EventDraft {
  if (draft.allDay) {
    const startAt = endOfDay(endAt) < draft.startAt ? endAt : draft.startAt;
    return normalize({ ...draft, startAt, endAt });
  }
  const startAt = endAt <= draft.startAt ? new Date(endAt.getTime() - HOUR_MS) : draft.startAt;
  return { ...draft, startAt, endAt };
}

/** 며칠짜리로 늘릴 수 있는 끝 */
export const MAX_SPAN_DAYS = 60;

/** 며칠에 걸치나(1 = 하루) */
export function spanDays(draft: EventDraft): number {
  return coveredDays(draft.startAt, draft.endAt);
}

/**
 * n일짜리로 바꾼다 — 끝나는 시각은 그대로 두고 날짜만 옮긴다. 하루로 줄여 끝이 시작보다 앞서면 한 시간짜리.
 * 23:00~00:00 처럼 끝 시각이 일러 n일로 안 세어지면(coveredDays 의 12시간 규칙) 끝 시각을 시작 시각에 맞춘다.
 */
export function withDays(draft: EventDraft, n: number): EventDraft {
  const days = Math.min(Math.max(n, 1), MAX_SPAN_DAYS);
  const endAt = new Date(draft.endAt);
  endAt.setFullYear(draft.startAt.getFullYear(), draft.startAt.getMonth(), draft.startAt.getDate() + days - 1);
  if (coveredDays(draft.startAt, endAt) < days && days > 1) endAt.setHours(draft.startAt.getHours(), draft.startAt.getMinutes(), 0, 0);
  return normalize({ ...draft, endAt: endAt > draft.startAt ? endAt : new Date(draft.startAt.getTime() + HOUR_MS) });
}

/** 하루 종일 켜기/끄기 — 끄면 그날 다음 30분부터 한 시간 */
export function withAllDay(draft: EventDraft, allDay: boolean, now = new Date()): EventDraft {
  if (allDay) return normalize({ ...draft, allDay });
  const startAt = new Date(draft.startAt);
  startAt.setHours(0, Math.min(now.getHours() * 2 + (now.getMinutes() < 30 ? 1 : 2), 47) * 30, 0, 0);
  return { ...draft, allDay, startAt, endAt: new Date(startAt.getTime() + HOUR_MS) };
}

/** 화면에 켜 보일 요일 */
export function activeWeekdays(draft: EventDraft): number[] {
  return draft.weekdays ?? [draft.startAt.getDay()];
}

/** 요일 하나를 켜고 끈다 — 마지막 하나는 끌 수 없다(회차가 0 이면 캘린더에서 사라진다) */
export function toggleWeekday(draft: EventDraft, day: number): EventDraft {
  const on = activeWeekdays(draft);
  const next = on.includes(day) ? on.filter((d) => d !== day) : [...on, day].sort();
  return next.length === 0 ? draft : { ...draft, weekdays: next };
}

/** 화면 값 → 저장할 값(제목은 다듬는다). 공유·알림은 화면이 따로 다룬다 */
export function draftToInput(draft: EventDraft): CreateEventInput {
  const days = activeWeekdays(draft);
  const onlyStartDay = days.length === 1 && days[0] === draft.startAt.getDay();
  const custom = draft.repeat === 'weekly' && !onlyStartDay;
  return {
    title: draft.title.trim(),
    startAt: draft.startAt,
    endAt: draft.endAt,
    allDay: draft.allDay,
    repeatType: custom ? 'custom_weekly' : draft.repeat,
    ...(custom ? { repeatWeekdays: days } : {}),
    location: draft.location.trim(),
    description: draft.memo.trim(),
    color: draft.color,
  };
}

/**
 * 반복 일정에서 한 회차를 고쳤을 때 «첫 회»의 새 시각 — 날짜는 옮긴 만큼만, 시각과 길이는 고친 그대로.
 * 반복이 아니면 occurrence = 첫 회라 고친 시각이 그대로 나온다.
 * @param first      - DB 에 있는 첫 회 시작
 * @param occurrence - 화면을 열 때 보여 준 시작
 * @param draft      - 고친 값
 */
export function seriesTimes(first: Date, occurrence: Date, draft: EventDraft): { startAt: Date; endAt: Date } {
  const movedDays = Math.round((startOfDay(draft.startAt).getTime() - startOfDay(occurrence).getTime()) / DAY_MS);
  const startAt = new Date(first);
  startAt.setDate(startAt.getDate() + movedDays);
  startAt.setHours(draft.startAt.getHours(), draft.startAt.getMinutes(), 0, 0);
  return { startAt, endAt: new Date(startAt.getTime() + (draft.endAt.getTime() - draft.startAt.getTime())) };
}
