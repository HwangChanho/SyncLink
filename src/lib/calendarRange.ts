/** calendarRange — 날짜 키와, 캘린더·홈이 일정을 읽어 올 범위. */

/** Returns the ISO date key (YYYY-MM-DD) for a Date. */
export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * 캘린더가 읽어 올 범위 — 보는 달과 앞뒤 한 달씩(양 끝 포함).
 * 앞뒤 달까지 한 번에 읽어 두면 달을 넘기는 순간 기다림 없이 보이고, 흐리게 그리는 앞뒤 달 칸도 함께 채워진다.
 * 달력 칸은 많아야 앞뒤로 6일이라 늘 이 안에 든다.
 * @param year   - 보는 달의 연도
 * @param month0 - 보는 달(0 = 1월)
 */
export function calendarWindow(year: number, month0: number): { start: Date; end: Date } {
  return { start: new Date(year, month0 - 1, 1), end: new Date(year, month0 + 2, 0, 23, 59, 59, 999) };
}
