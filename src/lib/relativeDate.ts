/**
 * 날짜 셈 — 며칠 더하기 · 오늘부터 며칠. 시각은 버리고 기기 시간대의 날짜로만 센다.
 * (예전 «상대일 일정»이 쓰던 파일 — 지금은 기념일·함께한 날이 쓴다)
 */

const ONE_DAY_MS = 24 * 60 * 60 * 1000;

/** Strip the time-of-day → local midnight, so differences are calendar days. */
function atLocalMidnight(d: Date): Date {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

/**
 * Add `days` calendar days to `base`, returning a new local-midnight Date.
 */
export function addDays(base: Date, days: number): Date {
  const x = atLocalMidnight(base);
  x.setDate(x.getDate() + days);
  return x;
}

/**
 * Calendar-day difference from today to `target` (local time).
 *   - target today      →  0
 *   - target tomorrow   →  1   (shown as "D-1")
 *   - target yesterday  → -1   (shown as "D+1")
 *
 * @param now - injectable "today" for testing; defaults to the current time.
 */
export function dDayFromToday(target: Date, now: Date = new Date()): number {
  const a = atLocalMidnight(now).getTime();
  const b = atLocalMidnight(target).getTime();
  return Math.round((b - a) / ONE_DAY_MS);
}
