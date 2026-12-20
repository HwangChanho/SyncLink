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
}

/** 다음 기념일 */
export interface Milestone {
  kind: MilestoneKind;
  /** years: 1·2… · days: 100·200… · custom: 0 */
  n: number;
  /** custom 일 때 기념일 이름, 그 밖엔 null */
  title: string | null;
  /** 그날 'YYYY-MM-DD' */
  date: string;
  /** 남은 날(오늘이면 0) */
  daysLeft: number;
  /** 0~1 진행(지난 같은 종류 기준점 → 그날). 한 번뿐인 기념일은 기준점이 없어 null */
  progress: number | null;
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

  if (!item.repeatYearly) {
    const left = diffDays(today, origin);
    return left < 0 ? null : { kind: 'custom', n: 0, title: item.title, date: item.date, daysLeft: left, progress: null };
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
  };
}

/**
 * 다음 기념일 하나.
 *
 * @param startedOn     - 사귄 날 'YYYY-MM-DD'(null = 아직 안 정함 → 100일·주년 후보 없음)
 * @param anniversaries - 직접 넣은 기념일들
 * @param now           - 지금(시험용 주입). 기본 = 지금
 * @returns 가장 가까운 기념일. 후보가 하나도 없으면 null(카드를 숨긴다)
 */
export function nextMilestone(
  startedOn: string | null,
  anniversaries: readonly MilestoneAnniversary[],
  now: Date = new Date(),
): Milestone | null {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const candidates: Milestone[] = [];

  const start = startedOn ? parseLocalDate(startedOn) : null;
  // 사귄 날이 미래(잘못 넣음)면 100일·주년을 세지 않는다
  if (start && start <= today) {
    candidates.push(nextHundred(start, today), nextYear(start, today));
  }
  for (const item of anniversaries) {
    const m = nextCustom(item, today);
    if (m) candidates.push(m);
  }

  candidates.sort((a, b) => a.daysLeft - b.daysLeft || KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
  return candidates[0] ?? null;
}
