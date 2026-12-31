/**
 * coupleCalendar — 둘의 캘린더(2.0 · LEAD 12-21 «달 한 장 + 자연어 입력») 달력 칸 계산.
 *
 * 한 장 = 일요일부터 시작하는 주들. 첫 주 앞의 빈칸은 null, 마지막 주 뒤는 채우지 않는다(시안 그대로).
 */
import type { TFunction } from 'i18next';
import type { EventSummary } from '@/types';
import { coveredDays, formatLocalDate } from './coupleDays';
import type { DayMilestone } from './coupleMilestones';
import { eventTint } from './eventColor';
import { splitOccurrenceId } from './recurrence';

/** 달력 한 칸 — 'YYYY-MM-DD' 또는 빈칸(null) */
export type MonthCell = string | null;

/**
 * 한 달의 주들.
 *
 * @param year   - 연도
 * @param month0 - 달(0 = 1월)
 * @returns 주(7칸 이하) 배열. 첫 주는 앞을 null 로 채워 요일을 맞춘다
 */
export function monthWeeks(year: number, month0: number): MonthCell[][] {
  const cells: MonthCell[] = [];
  // 1일의 요일(0 = 일요일)만큼 앞을 비운다
  const lead = new Date(year, month0, 1).getDay();
  for (let i = 0; i < lead; i++) cells.push(null);
  const lastDay = new Date(year, month0 + 1, 0).getDate();
  for (let d = 1; d <= lastDay; d++) cells.push(formatLocalDate(new Date(year, month0, d)));

  const weeks: MonthCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/**
 * 달력에 그릴 주들 — monthWeeks 의 빈칸을 앞뒤 달 날짜로 채운다(그 칸은 MonthGrid 가 흐리게 그린다).
 *
 * @param year   - 연도
 * @param month0 - 달(0 = 1월)
 * @returns 주(늘 7칸) 배열. 주의 수는 monthWeeks 와 같다
 */
export function gridWeeks(year: number, month0: number): string[][] {
  const lead = new Date(year, month0, 1).getDay();
  return monthWeeks(year, month0).map((_, wi) =>
    Array.from({ length: 7 }, (_, ci) => formatLocalDate(new Date(year, month0, 1 - lead + wi * 7 + ci))));
}

/**
 * 달을 n 만큼 옮긴다.
 *
 * @param year   - 연도
 * @param month0 - 달(0 = 1월)
 * @param delta  - 옮길 달 수(음수 = 이전)
 * @returns 옮긴 { year, month0 }
 */
export function shiftMonth(year: number, month0: number, delta: number): { year: number; month0: number } {
  const d = new Date(year, month0 + delta, 1);
  return { year: d.getFullYear(), month0: d.getMonth() };
}

/**
 * 기념일 표시 → 칸·날짜 카드에 쓸 짧은 이름(«1주년»·«300일»·직접 넣은 이름).
 *
 * @param m - 그날 기념일
 * @param t - 번역 함수(couple.h_years·h_days 문구를 쓴다)
 * @returns 짧은 이름
 */
export function milestoneLabel(m: DayMilestone, t: TFunction): string {
  if (m.kind === 'years') return t('couple.h_years', { n: m.n });
  if (m.kind === 'days') return t('couple.h_days', { n: m.n });
  return m.title ?? '';
}

// ─── 일정의 줄 ────────────────────────────────────────────────────────

/** 한 주에 겹쳐 그리는 줄 수 — 넘치는 일정·할 일은 점으로 */
export const MAX_LANES = 3;

/** 한 주 안의 줄 하나 */
export interface WeekBar {
  id: string;
  title: string;
  /** 칠할 색 */
  tint: string;
  /** 이 주에서 차지하는 칸(0 = 일요일) */
  from: number;
  to: number;
  /** 위에서 몇 번째 줄(0부터) */
  lane: number;
  /** 이 주에서 시작하나 · 끝나나 — 이어지는 쪽은 모서리를 둥글리지 않는다 */
  starts: boolean;
  ends: boolean;
  /** 할 일의 줄 — 속을 비운 띠로 그려 일정과 가른다 */
  todo: boolean;
}

/** 칸에 줄로 그릴 할 일 하나(안 끝난 것만 넘긴다) */
export interface GridTodo {
  id: string;
  /** 마감 날 'YYYY-MM-DD' */
  key: string;
  title: string;
  /** 넣은 사람 색 */
  tint: string;
}

/** 일정의 첫날·마지막 날 'YYYY-MM-DD' */
export function eventDays(e: Pick<EventSummary, 'startAt' | 'endAt'>): { first: string; last: string } {
  const last = new Date(e.startAt.getFullYear(), e.startAt.getMonth(), e.startAt.getDate() + coveredDays(e.startAt, e.endAt) - 1);
  return { first: formatLocalDate(e.startAt), last: formatLocalDate(last) };
}

/** 날짜별 목록 → 겹치지 않는 일정들. 여러 날 일정은 날마다 들어 있어 한 번만 남긴다. 시작 순 */
function uniqueEvents(keys: readonly MonthCell[], eventsByDate: Record<string, EventSummary[]>): EventSummary[] {
  const byId = new Map<string, EventSummary>();
  for (const key of keys) {
    if (key != null) for (const e of eventsByDate[key] ?? []) byId.set(e.id, e);
  }
  return [...byId.values()].sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
}

/**
 * 한 주의 줄들 — 하루짜리도 제목이 보이게 한 칸 줄로. 먼저 시작한 일정이 위, 같은 날 시작이면 긴 것이 위.
 * 할 일은 일정이 자리를 다 잡은 뒤 그날의 빈 줄에 놓는다(일정을 밀어내지 않게).
 * @param week         - gridWeeks 의 한 주
 * @param eventsByDate - 날짜 → 그날 일정
 * @param todos        - 줄로 그릴 할 일(다른 주의 것이 섞여 있어도 된다)
 */
export function weekBars(
  week: readonly MonthCell[], eventsByDate: Record<string, EventSummary[]>, todos: readonly GridTodo[] = [],
): WeekBar[] {
  const spans = uniqueEvents(week, eventsByDate)
    .map((event) => ({ event, ...eventDays(event) }))
    .sort((a, b) => a.first.localeCompare(b.first) || b.last.localeCompare(a.last));
  /** 줄마다 마지막으로 찬 칸 */
  const filled: number[] = [];
  const bars: WeekBar[] = [];
  for (const { event, first, last } of spans) {
    const inside = week.flatMap((key, i) => (key != null && key >= first && key <= last ? [i] : []));
    const from = inside[0];
    const to = inside[inside.length - 1];
    if (from === undefined || to === undefined) continue;
    let lane = filled.findIndex((end) => end < from);
    if (lane === -1) lane = filled.length;
    if (lane >= MAX_LANES) continue;
    filled[lane] = to;
    bars.push({
      id: event.id, title: event.title, tint: eventTint(event.color, event.isOwn),
      from, to, lane, starts: week[from] === first, ends: week[to] === last, todo: false,
    });
  }
  for (const { id, key, title, tint } of todos) {
    const at = week.indexOf(key);
    if (at === -1) continue;
    const taken = new Set(bars.filter((b) => b.from <= at && at <= b.to).map((b) => b.lane));
    let lane = 0;
    while (taken.has(lane)) lane++;
    if (lane < MAX_LANES) bars.push({ id, title, tint, from: at, to: at, lane, starts: true, ends: true, todo: true });
  }
  return bars;
}

/**
 * 칸의 점 색들 — 줄로 그린 것은 빼고, 같은 색은 한 번, 많아도 세 개.
 * @param events - 그날 일정
 * @param bars   - 그 주의 줄(weekBars)
 * @param todos  - 그날 안 끝난 할 일
 */
export function dayDots(events: readonly EventSummary[], bars: readonly WeekBar[], todos: readonly GridTodo[]): string[] {
  const drawn = new Set(bars.map((b) => b.id));
  const tints = events.filter((e) => !drawn.has(e.id)).map((e) => eventTint(e.color, e.isOwn));
  const rest = todos.filter((td) => !drawn.has(td.id)).map((td) => td.tint);
  return [...new Set([...tints, ...rest])].slice(0, 3);
}

// ─── 이 달 일정 목록 ─────────────────────────────────────────────────────────

/** 이 달 목록의 일정 한 줄 */
export interface MonthEvent {
  event: EventSummary;
  /** «5» · «5–8» · 지난달부터 «–8» · 다음 달까지 «28–» */
  when: string;
  /** 정렬·지남 판단에 쓰는 첫날·마지막 날 */
  first: string;
  last: string;
}

/** 한 달에 이보다 자주 돌아오는 반복 일정은 한 줄로 묶는다(매일 반복이 목록을 채우지 않게) */
const MAX_REPEAT_ROWS = 5;

/**
 * 이 달 일정을 날짜 순서로. 여러 날 일정은 한 줄.
 * @param weeks        - monthWeeks
 * @param eventsByDate - 날짜 → 그날 일정
 */
export function monthEvents(weeks: readonly MonthCell[][], eventsByDate: Record<string, EventSummary[]>): MonthEvent[] {
  const keys = weeks.flat().filter((k): k is string => k != null);
  const monthFirst = keys[0] ?? '';
  const monthLast = keys[keys.length - 1] ?? '';

  // 반복 일정은 회차마다 id 뒤에 날짜가 붙는다 → 원래 id 로 모은다
  const groups = new Map<string, EventSummary[]>();
  for (const e of uniqueEvents(keys, eventsByDate)) {
    const { eventId } = splitOccurrenceId(e.id);
    groups.set(eventId, [...(groups.get(eventId) ?? []), e]);
  }

  const rows = [...groups.values()].flatMap((list) => {
    const lines = list.length > MAX_REPEAT_ROWS ? [[list[0], list[list.length - 1]]] : list.map((e) => [e, e]);
    return lines.flatMap(([a, b]): MonthEvent[] => {
      if (!a || !b) return [];
      const { first } = eventDays(a);
      const { last } = eventDays(b);
      const from = first < monthFirst ? '' : String(Number(first.slice(8)));
      const to = last > monthLast ? '' : String(Number(last.slice(8)));
      return [{ event: a, when: first === last ? from : `${from}–${to}`, first, last }];
    });
  });
  return rows.sort((a, b) => a.first.localeCompare(b.first)
    || Number(b.event.allDay) - Number(a.event.allDay)
    || a.event.startAt.getTime() - b.event.startAt.getTime());
}
