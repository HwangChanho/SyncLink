/**
 * eventChange — «상대가 넣은 일정은 물어보고 바꾸기»(111)의 판정만. 서버 호출은 eventChangeService.
 */
import type { TFunction } from 'i18next';
import { draftToInput, seriesTimes, type EventDraft } from './eventDraft';
import { EVENT_COLORS, pickedColor } from './eventColor';
import { formatEventWhen } from './eventWhen';

/** 서버로 보내고 받는 칸 — events 의 칸 이름 그대로(바꾸자는 칸만 들어 있다) */
export interface EventPatch {
  title?: string;
  start_at?: string;
  end_at?: string;
  all_day?: boolean;
  repeat_type?: string;
  repeat_weekdays?: number[] | null;
  location?: string | null;
  description?: string | null;
  color?: string | null;
}

export interface EventChange {
  id: string;
  /** 내가 물었나 */
  mine: boolean;
  kind: 'edit' | 'delete';
  /** 물을 때의 일정 제목 */
  title: string;
  patch: EventPatch;
  /** 지금 일정의 값 — 답을 기다리는 것만. 답이 온 것은 null */
  now: EventPatch | null;
  status: 'pending' | 'accepted' | 'declined';
  /** 안 되는 이유 — 안 적었으면 null */
  reason: string | null;
}

/** 시트의 한 줄 — «지금 → 바꿀 것» */
export interface ChangeLine {
  key: 'title' | 'when' | 'repeat' | 'location' | 'memo' | 'color';
  from: string;
  to: string;
}

/**
 * 고친 화면에서 바뀐 칸만 뽑는다. 안 건드린 칸은 넣지 않는다 — 답을 기다리는 동안 상대가 고친 것을 되돌리지 않게.
 * @param first  - DB 에 있는 첫 회 시작(반복이 아니면 그 일정의 시작)
 * @param opened - 화면을 열 때의 값
 * @param draft  - 고친 값
 * @returns 바뀐 것이 없으면 null(내 알림만 바꾼 경우 포함)
 */
export function changedFields(first: Date, opened: EventDraft, draft: EventDraft): EventPatch | null {
  const a = draftToInput(opened);
  const b = draftToInput(draft);
  const patch: EventPatch = {};
  if (a.title !== b.title) patch.title = b.title;
  // 시작·끝·하루 종일은 늘 함께 — 하나만 바뀌면 끝이 시작보다 앞설 수 있다
  if (a.startAt.getTime() !== b.startAt.getTime() || a.endAt.getTime() !== b.endAt.getTime() || a.allDay !== b.allDay) {
    const { startAt, endAt } = seriesTimes(first, opened.startAt, draft);
    patch.start_at = startAt.toISOString();
    patch.end_at = endAt.toISOString();
    patch.all_day = draft.allDay;
  }
  if (a.repeatType !== b.repeatType || String(a.repeatWeekdays) !== String(b.repeatWeekdays)) {
    patch.repeat_type = b.repeatType ?? 'none';
    patch.repeat_weekdays = b.repeatWeekdays ?? null;
  }
  if (a.location !== b.location) patch.location = b.location || null;
  if (a.description !== b.description) patch.description = b.description || null;
  if (a.color !== b.color) patch.color = b.color ?? null;
  return Object.keys(patch).length > 0 ? patch : null;
}

/** 반복 이름 — «매주 월·수» */
function repeatLabel(p: EventPatch, t: TFunction): string {
  const names = t('time.week_days', { returnObjects: true }) as string[];
  switch (p.repeat_type) {
    case 'daily': return t('time.daily');
    case 'weekly': return t('time.weekly');
    case 'monthly': return t('time.monthly');
    case 'yearly': return t('time.annual');
    case 'custom_weekly': return `${t('time.weekly')} ${(p.repeat_weekdays ?? []).map((d) => names[d]).join('·')}`;
    default: return t('time.no_repeat');
  }
}

/** 색 이름 — 안 골랐으면 «기본 색» */
function colorLabel(color: string | null | undefined, t: TFunction): string {
  const value = pickedColor(color);
  const name = EVENT_COLORS.find((c) => c.value === value)?.name ?? 'default';
  return t(`event.form.color_${name}`);
}

/**
 * 언제 — 반복 일정에서 날짜가 그대로면 시각만 적는다(첫 회 날짜는 몇 달 전이라 헷갈린다).
 * @param p        - 시각이 든 값
 * @param timeOnly - 시각만
 */
function whenLabel(p: EventPatch, timeOnly: boolean, locale: string): string {
  const start = new Date(p.start_at ?? NaN);
  const end = new Date(p.end_at ?? NaN);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return '';
  if (!timeOnly) return formatEventWhen(start, end, p.all_day === true, locale);
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hour12: false });
  return `${time.format(start)} – ${time.format(end)}`;
}

/** 같은 날 안에서 시작하고 끝나는, 시각이 있는 일정인가 */
const withinDay = (p: EventPatch) => !p.all_day && new Date(p.start_at ?? NaN).toDateString() === new Date(p.end_at ?? NaN).toDateString();

/**
 * 답을 기다리는 요청의 «지금 → 바꿀 것» 줄들. 지우기 요청이나 답이 온 요청은 빈 목록.
 */
export function changeLines(change: EventChange, t: TFunction, locale: string): ChangeLine[] {
  const { now, patch } = change;
  if (!now || change.kind === 'delete') return [];
  const next: EventPatch = { ...now, ...patch };
  const lines: ChangeLine[] = [];
  const none = t('event.empty');
  if ('title' in patch) lines.push({ key: 'title', from: now.title ?? '', to: next.title ?? '' });
  if ('start_at' in patch) {
    const timeOnly = (now.repeat_type ?? 'none') !== 'none' && withinDay(now) && withinDay(next)
      && new Date(now.start_at ?? NaN).toDateString() === new Date(next.start_at ?? NaN).toDateString();
    lines.push({ key: 'when', from: whenLabel(now, timeOnly, locale), to: whenLabel(next, timeOnly, locale) });
  }
  if ('repeat_type' in patch) lines.push({ key: 'repeat', from: repeatLabel(now, t), to: repeatLabel(next, t) });
  if ('location' in patch) lines.push({ key: 'location', from: now.location || none, to: next.location || none });
  if ('description' in patch) lines.push({ key: 'memo', from: now.description || none, to: next.description || none });
  if ('color' in patch) lines.push({ key: 'color', from: colorLabel(now.color, t), to: colorLabel(next.color, t) });
  return lines;
}
