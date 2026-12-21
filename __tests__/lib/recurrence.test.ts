/** 반복 일정 펼치기 — 오래된 반복이 사라지거나 날짜가 밀리지 않는지 */
import { expandRecurrence } from '@/lib/recurrence';
import { formatLocalDate } from '@/lib/coupleDays';

const event = (start: Date, repeatType: string, extra: object = {}) => ({
  id: 'e1', title: '회의', startAt: start, endAt: new Date(start.getTime() + 60 * 60 * 1000), repeatType, ...extra,
}) as unknown as Parameters<typeof expandRecurrence>[0];
/** 그 달에 보일 날짜들 */
const inMonth = (e: Parameters<typeof expandRecurrence>[0], year: number, month: number) =>
  expandRecurrence(e, new Date(year, month - 1, 1), new Date(year, month, 0, 23, 59)).map((o) => formatLocalDate(o.startAt));

it('매일 반복은 3년 뒤에도 그 달 날짜가 모두 나온다', () => {
  const days = inMonth(event(new Date(2024, 0, 10, 9, 0), 'daily'), 2027, 2);
  expect(days).toHaveLength(28);
  expect(days[0]).toBe('2027-02-01');
});

it('매주 반복은 10년 뒤에도 같은 요일에 나온다', () => {
  const days = inMonth(event(new Date(2016, 0, 4, 9, 0), 'weekly'), 2026, 12); // 월요일
  expect(days).toEqual(['2026-12-07', '2026-12-14', '2026-12-21', '2026-12-28']);
});

it('매월 31일 반복은 짧은 달에는 말일로 가고, 다음 달에 31일로 돌아온다', () => {
  const e = event(new Date(2026, 0, 31, 9, 0), 'monthly');
  expect(inMonth(e, 2026, 2)).toEqual(['2026-02-28']);
  expect(inMonth(e, 2026, 3)).toEqual(['2026-03-31']);
  expect(inMonth(e, 2026, 4)).toEqual(['2026-04-30']);
});

it('2월 29일 매년 반복은 평년에 2월 28일', () => {
  const e = event(new Date(2024, 1, 29, 9, 0), 'yearly');
  expect(inMonth(e, 2026, 2)).toEqual(['2026-02-28']);
  expect(inMonth(e, 2028, 2)).toEqual(['2028-02-29']);
});

it('시작 전과 끝난 뒤에는 나오지 않는다', () => {
  const e = event(new Date(2026, 5, 10, 9, 0), 'daily', { repeatUntil: new Date(2026, 5, 12, 23, 59) });
  expect(inMonth(e, 2026, 5)).toEqual([]);
  expect(inMonth(e, 2026, 6)).toEqual(['2026-06-10', '2026-06-11', '2026-06-12']);
});
