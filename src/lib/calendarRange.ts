/** calendarRange — 날짜 키와, 캘린더·홈이 일정을 읽어 올 범위. */

/** 한 달(달력 칸 전체) 또는 다섯 주(이번 주 앞뒤 2주) */
export type ViewMode = 'month' | 'week';

/** Returns the ISO date key (YYYY-MM-DD) for a Date. */
export function toDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * 일정을 읽어 올 범위(양 끝 포함).
 * @param date - 기준 날짜
 * @param mode - month: 그 달 달력에 보이는 첫 칸 ~ 마지막 칸 · week: 그 주 앞뒤 2주까지 35일
 */
export function getViewRange(date: Date, mode: ViewMode): { start: Date; end: Date } {
  if (mode === 'month') {
    const firstOfMonth = new Date(date.getFullYear(), date.getMonth(), 1);
    const start = new Date(firstOfMonth);
    start.setDate(start.getDate() - firstOfMonth.getDay());
    start.setHours(0, 0, 0, 0);
    const lastOfMonth = new Date(date.getFullYear(), date.getMonth() + 1, 0);
    const end = new Date(lastOfMonth);
    end.setDate(end.getDate() + (6 - lastOfMonth.getDay()));
    end.setHours(23, 59, 59, 999);
    return { start, end };
  }
  const start = new Date(date);
  start.setDate(start.getDate() - start.getDay() - 14); // 일요일 기준 -2주
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 34); // 35일 (5주)
  end.setHours(23, 59, 59, 999);
  return { start, end };
}
