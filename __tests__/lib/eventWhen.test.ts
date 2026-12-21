/** eventWhen — 일정의 «언제» 한 줄 */
import { formatEventWhen } from '@/lib/eventWhen';

const at = (d: number, h = 0, m = 0) => new Date(2026, 11, d, h, m);

it('같은 날이면 끝은 시각만', () => {
  expect(formatEventWhen(at(26, 19), at(26, 21, 30), false, 'ko')).toBe('12월 26일 (토) 19:00 – 21:30');
});
it('다른 날에 끝나면 끝 날짜도 적는다', () => {
  expect(formatEventWhen(at(26, 22), at(27, 1), false, 'ko')).toBe('12월 26일 (토) 22:00 – 12월 27일 (일) 01:00');
});
it('종일이면 시각이 없다', () => {
  expect(formatEventWhen(at(26), at(26, 23, 59), true, 'ko')).toBe('12월 26일 (토)');
  expect(formatEventWhen(at(26), at(28), true, 'ko')).toBe('12월 26일 (토) – 12월 28일 (월)');
});
it('끝이 없으면 시작만', () => {
  expect(formatEventWhen(at(26, 9, 5), null, false, 'ko')).toBe('12월 26일 (토) 09:05');
});
