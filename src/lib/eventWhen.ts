/**
 * formatEventWhen — 일정의 «언제»를 한 줄로: «12월 26일 (토) 19:00 – 21:00».
 * 날짜·시각 모양은 둘의 캘린더(CoupleCalendar)와 같다(언어별 Intl, 24시간).
 *
 * @param startAt - 시작
 * @param endAt - 끝. null 이면 시작만
 * @param allDay - 종일이면 시각을 적지 않는다
 * @param locale - 표시 언어(i18n.language)
 * @returns 같은 날이면 끝 시각만, 다른 날이면 끝 날짜도 붙인 한 줄
 */
export function formatEventWhen(startAt: Date, endAt: Date | null, allDay: boolean, locale: string): string {
  const day = new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric', weekday: 'short' });
  const time = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hour12: false });
  const sameDay = !endAt || startAt.toDateString() === endAt.toDateString();
  if (allDay) return sameDay ? day.format(startAt) : `${day.format(startAt)} – ${day.format(endAt)}`;
  const start = `${day.format(startAt)} ${time.format(startAt)}`;
  if (!endAt) return start;
  return `${start} – ${sameDay ? '' : `${day.format(endAt)} `}${time.format(endAt)}`;
}
