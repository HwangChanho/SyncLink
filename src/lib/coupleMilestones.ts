/**
 * coupleMilestones — 둘의 홈 «다음 기념일» 카드 계산(2.0).
 *
 * 🔑 LEAD 12-21 결정: 후보 = ① 100일 단위(100·200·300…일) ② 주년(1·2…주년) ③ 직접 넣은 기념일(anniversaries 표)
 *    → 그중 **가장 가까운 것 하나**(오늘 포함). 같은 날이면 주년 → 100일 단위 → 직접 넣은 것 순.
 * 세는 법은 coupleDays 와 같다: 사귄 날 = 1일(100일 = 사귄 날 + 99일). 모든 날짜는 기기 지역 «달력 날짜».
 * 2월 29일(사귄 날·기념일)은 그날이 없는 해엔 2월 28일로 본다.
 */
import { formatLocalDate, parseLocalDate } from './coupleDays';

/** 기념일 종류 — 같은 날 우선순위도 이 순서 */
export type MilestoneKind = 'years' | 'days' | 'custom';

/** 직접 넣은 기념일(anniversaries 행에서 쓰는 칸만 — date 는 'YYYY-MM-DD' 그대로) */
export interface MilestoneAnniversary {
  title: string;
  date: string;
  repeatYearly: boolean;
  /** 매달(110) — repeatYearly 와 함께 참일 수 없다 */
  repeatMonthly?: boolean;
  /** 있으면 «고정» 열쇠로 쓴다(직접 넣은 것의 번호) */
  id?: string;
  /** 그림 이름(constants/ddayIcons) */
  icon?: string;
  /** 며칠 전에 알릴까(0 = 당일). 없으면 기본 */
  remindDays?: readonly number[];
}

/** 저절로 세는 기념일을 켜고 끈 값 — days = 100일마다 · years = 매년(stores/milestonePrefsStore) */
export interface AutoMilestones {
  days: boolean;
  years: boolean;
}

/** 기본 = 둘 다 켬 */
export const ALL_AUTO: AutoMilestones = { days: true, years: true };

/** 다음 기념일 */
export interface Milestone {
  kind: MilestoneKind;
  /** years: 1·2… · days: 100·200… · custom: 0 */
  n: number;
  /** custom 일 때 기념일 이름, 그 밖엔 null */
  title: string | null;
  /** 그날 'YYYY-MM-DD' */
  date: string;
  /** 남은 날(오늘이면 0). 지난 날을 세는 것(countedUp)은 음수 — -120 = D+120 */
  daysLeft: number;
  /** 0~1 진행(지난 같은 종류 기준점 → 그날). 한 번뿐인 기념일은 기준점이 없어 null */
  progress: number | null;
  /** 직접 넣은 것이면 그 기념일 */
  item?: MilestoneAnniversary;
}

/** 같은 날 우선순위(작을수록 먼저) */
const KIND_ORDER: Record<MilestoneKind, number> = { years: 0, days: 1, custom: 2 };

/** 두 지역 자정 사이 날 수 — 서머타임으로 하루가 23·25시간인 날이 있어 반올림한다 */
function diffDays(from: Date, to: Date): number {
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
}

/** n일 뒤 지역 자정 */
function addDays(date: Date, n: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
}

/** src 와 같은 월·일의 year 년 날짜. 그해에 없는 날(2/29)이면 그달 마지막 날 */
function sameDayInYear(src: Date, year: number): Date {
  const d = new Date(year, src.getMonth(), src.getDate());
  return d.getMonth() === src.getMonth() ? d : new Date(year, src.getMonth() + 1, 0);
}

/** src 와 같은 날의 그달 날짜(month0 은 12 이상·음수도 된다). 그달에 없는 날(31일)이면 마지막 날 */
function sameDayInMonth(src: Date, year: number, month0: number): Date {
  const last = new Date(year, month0 + 1, 0);
  return src.getDate() > last.getDate() ? last : new Date(year, month0, src.getDate());
}

/** 0~1 로 자른다 */
function clamp01(v: number): number {
  return Math.min(1, Math.max(0, v));
}

/** ① 다음 100일 단위(오늘이 그날이면 오늘) */
function nextHundred(start: Date, today: Date): Milestone {
  const count = diffDays(start, today) + 1; // 오늘이 몇 번째 날(사귄 날 = 1)
  const n = count % 100 === 0 ? count : Math.ceil(count / 100) * 100;
  // 지난 기준점: 첫 100일은 사귄 날(1일째), 그 뒤는 바로 앞 100일 단위
  const prev = Math.max(1, n - 100);
  return {
    kind: 'days', n, title: null,
    date: formatLocalDate(addDays(start, n - 1)),
    daysLeft: n - count,
    progress: clamp01((count - prev) / (n - prev)),
  };
}

/** ② 다음 주년(오늘이 그날이면 오늘) */
function nextYear(start: Date, today: Date): Milestone {
  let k = Math.max(1, today.getFullYear() - start.getFullYear());
  let date = sameDayInYear(start, start.getFullYear() + k);
  if (date < today) {
    k += 1;
    date = sameDayInYear(start, start.getFullYear() + k);
  }
  const prev = k === 1 ? start : sameDayInYear(start, start.getFullYear() + k - 1);
  return {
    kind: 'years', n: k, title: null,
    date: formatLocalDate(date),
    daysLeft: diffDays(today, date),
    progress: clamp01(diffDays(prev, today) / diffDays(prev, date)),
  };
}

/** ③ 직접 넣은 기념일의 다음 날. 한 번뿐이고 이미 지났으면 null */
function nextCustom(item: MilestoneAnniversary, today: Date): Milestone | null {
  const origin = parseLocalDate(item.date);
  if (!origin) return null;

  if (!item.repeatYearly && !item.repeatMonthly) {
    const left = diffDays(today, origin);
    return left < 0 ? null : { kind: 'custom', n: 0, title: item.title, date: item.date, daysLeft: left, progress: null, item };
  }

  if (item.repeatMonthly) {
    // 매달: 이번 달 그날 → 지났으면 다음 달. 첫 회 전이면 처음 날짜
    let month = today.getMonth();
    if (sameDayInMonth(origin, today.getFullYear(), month) < today) month += 1;
    let date = sameDayInMonth(origin, today.getFullYear(), month);
    if (origin > date) date = origin;
    const prev = sameDayInMonth(origin, date.getFullYear(), date.getMonth() - 1);
    return {
      kind: 'custom', n: 0, title: item.title, date: formatLocalDate(date), daysLeft: diffDays(today, date),
      progress: clamp01(diffDays(prev, today) / diffDays(prev, date)), item,
    };
  }

  // 매년: 올해 그날 → 지났으면 내년. 처음 날짜가 더 뒤면(첫 회 전) 처음 날짜
  let date = sameDayInYear(origin, today.getFullYear());
  if (date < today) date = sameDayInYear(origin, today.getFullYear() + 1);
  if (origin > date) date = origin;
  const prev = sameDayInYear(origin, date.getFullYear() - 1);
  return {
    kind: 'custom', n: 0, title: item.title,
    date: formatLocalDate(date),
    daysLeft: diffDays(today, date),
    progress: clamp01(diffDays(prev, today) / diffDays(prev, date)),
    item,
  };
}

/**
 * 다가오는 기념일 전부 — 다음 100일 단위 하나 · 다음 주년 하나 · 직접 넣은 것마다 다음 날 하나, 가까운 순.
 * (인자는 nextMilestone 과 같다)
 */
export function upcomingMilestones(
  startedOn: string | null,
  anniversaries: readonly MilestoneAnniversary[],
  now: Date = new Date(),
  auto: AutoMilestones = ALL_AUTO,
): Milestone[] {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const candidates: Milestone[] = [];

  const start = startedOn ? parseLocalDate(startedOn) : null;
  // 사귄 날이 미래(잘못 넣음)면 100일·주년을 세지 않는다
  if (start && start <= today) {
    if (auto.days) candidates.push(nextHundred(start, today));
    if (auto.years) candidates.push(nextYear(start, today));
  }
  for (const item of anniversaries) {
    const m = nextCustom(item, today);
    if (m) candidates.push(m);
  }

  return candidates.sort((a, b) => a.daysLeft - b.daysLeft || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
}

/**
 * 다음 기념일 하나.
 *
 * @param startedOn     - 사귄 날 'YYYY-MM-DD'(null = 아직 안 정함 → 100일·주년 후보 없음)
 * @param anniversaries - 직접 넣은 기념일들
 * @param now           - 지금(시험용 주입). 기본 = 지금
 * @param auto          - 저절로 세는 것 중 켠 것(기본 = 전부)
 * @returns 가장 가까운 기념일. 후보가 하나도 없으면 null(카드를 숨긴다)
 */
export function nextMilestone(
  startedOn: string | null,
  anniversaries: readonly MilestoneAnniversary[],
  now: Date = new Date(),
  auto: AutoMilestones = ALL_AUTO,
): Milestone | null {
  return upcomingMilestones(startedOn, anniversaries, now, auto)[0] ?? null;
}

/** 이미 지난 한 번뿐인 날 → 지난 날 수(음수). 앞으로 올 날이거나 반복이면 null */
export function countedUp(item: MilestoneAnniversary, now: Date = new Date()): Milestone | null {
  const origin = parseLocalDate(item.date);
  if (!origin || item.repeatYearly || item.repeatMonthly) return null;
  const left = diffDays(new Date(now.getFullYear(), now.getMonth(), now.getDate()), origin);
  return left < 0 ? { kind: 'custom', n: 0, title: item.title, date: item.date, daysLeft: left, progress: null, item } : null;
}

/** «고정» 열쇠 — 직접 넣은 것은 번호, 저절로 세는 것은 종류('days'·'years') */
export const milestoneKey = (m: Milestone): string => m.item?.id ?? m.kind;

/** «D-12» · «D-DAY» · «D+120» */
export const ddayText = (daysLeft: number): string =>
  (daysLeft === 0 ? 'D-DAY' : daysLeft > 0 ? `D-${daysLeft}` : `D+${-daysLeft}`);

/**
 * 홈에 보일 디데이 하나 — 오늘이 그날인 것 → 고정한 것 → 가장 가까운 것.
 * @param pin - 고정한 열쇠(milestoneKey). 지워졌거나 꺼 둔 것이면 없는 셈 친다
 */
export function homeMilestone(
  startedOn: string | null,
  anniversaries: readonly MilestoneAnniversary[],
  now: Date,
  auto: AutoMilestones,
  pin: string | null,
): Milestone | null {
  const coming = upcomingMilestones(startedOn, anniversaries, now, auto);
  if (coming[0]?.daysLeft === 0 || !pin) return coming[0] ?? null;
  const past = anniversaries.find((a) => a.id === pin);
  return coming.find((m) => milestoneKey(m) === pin) ?? (past && countedUp(past, now)) ?? coming[0] ?? null;
}

// ─── 캘린더용: 한 달 안의 기념일 칸 ─────────────────────────────────────────────

/** 캘린더 칸 하나의 기념일 표시(그날 가장 앞선 것 하나) */
export interface DayMilestone {
  kind: MilestoneKind;
  /** years: 1·2… · days: 100·200… · custom: 0 */
  n: number;
  /** custom 일 때 기념일 이름, 그 밖엔 null */
  title: string | null;
}

/**
 * 한 달(캘린더 한 장) 안의 기념일 — 날짜 → 그날 표시 하나.
 *
 * 세는 법·우선순위는 nextMilestone 과 같다(사귄 날 = 1일 · 같은 날이면 주년 → 100일 단위 → 직접 넣은 것).
 * 사귄 날 그 자체(1일째)는 표시하지 않는다(기념일이 아니라 시작점).
 *
 * @param startedOn     - 사귄 날 'YYYY-MM-DD'(null = 100일·주년 없음)
 * @param anniversaries - 직접 넣은 기념일들
 * @param year          - 연도(예: 2026)
 * @param month0        - 달(0 = 1월)
 * @param auto          - 저절로 세는 것 중 켠 것(기본 = 전부)
 * @returns 'YYYY-MM-DD' → 그날 표시. 기념일 없는 날은 키가 없다
 */
export function milestonesInMonth(
  startedOn: string | null,
  anniversaries: readonly MilestoneAnniversary[],
  year: number,
  month0: number,
  auto: AutoMilestones = ALL_AUTO,
): Record<string, DayMilestone> {
  const out: Record<string, DayMilestone> = {};
  /** 같은 날 이미 있는 것보다 앞서는 종류만 덮어쓴다 */
  const put = (date: Date, mark: DayMilestone) => {
    if (date.getFullYear() !== year || date.getMonth() !== month0) return;
    const key = formatLocalDate(date);
    const prev = out[key];
    if (!prev || KIND_ORDER[mark.kind] < KIND_ORDER[prev.kind]) out[key] = mark;
  };

  const start = startedOn ? parseLocalDate(startedOn) : null;
  if (start) {
    // ① 주년 — 이 달에 사귄 날과 같은 월·일이 있고, 사귄 해보다 뒤면
    const k = year - start.getFullYear();
    if (auto.years && k >= 1) put(sameDayInYear(start, year), { kind: 'years', n: k, title: null });

    // ② 100일 단위 — 이 달 첫날·마지막 날의 «몇 번째 날» 사이에 있는 100의 배수
    const first = new Date(year, month0, 1);
    const last = new Date(year, month0 + 1, 0);
    const fromCount = Math.max(1, diffDays(start, first) + 1);
    const toCount = diffDays(start, last) + 1;
    for (let n = Math.ceil(fromCount / 100) * 100; auto.days && n <= toCount; n += 100) {
      put(addDays(start, n - 1), { kind: 'days', n, title: null });
    }
  }

  // ③ 직접 넣은 기념일 — 매년·매달이면 이 달의 그날(처음 날짜 전이면 아직 아님), 한 번뿐이면 그날만
  for (const item of anniversaries) {
    const origin = parseLocalDate(item.date);
    if (!origin) continue;
    const date = item.repeatMonthly ? sameDayInMonth(origin, year, month0) : item.repeatYearly ? sameDayInYear(origin, year) : origin;
    if (date < origin) continue;
    put(date, { kind: 'custom', n: 0, title: item.title });
  }
  return out;
}
