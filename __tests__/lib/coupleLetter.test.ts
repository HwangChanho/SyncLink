/** 편지 판정 — 봉함·열림·읽음, 순서, 홈 카드, 저절로 열릴 때까지 남은 시간 */
import { daysToOpen, homeLetter, letterState, msToNextOpen, sortLetters, type CoupleLetter } from '@/lib/coupleLetter';

const now = new Date(2026, 11, 26, 15, 0, 0);
const letter = (id: string, day: number, over: Partial<CoupleLetter> = {}): CoupleLetter => ({
  id, mine: false, body: null, openOn: `2026-12-${day}`, openAt: new Date(2026, 11, day), openedAt: null, ...over,
});

it('열리는 시각이 되기 전에는 봉해져 있고, 되는 순간 열 수 있다', () => {
  const l = letter('a', 27);
  expect(letterState(l, now)).toBe('sealed');
  expect(letterState(l, new Date(2026, 11, 26, 23, 59, 59))).toBe('sealed');
  expect(letterState(l, new Date(2026, 11, 27))).toBe('ready');
  expect(letterState({ ...l, openedAt: 'x' }, now)).toBe('read');
});

it('봉해진 편지의 남은 날은 늘 1 이상이다(시차로 내 달력이 먼저 그날이 돼도)', () => {
  expect(daysToOpen('2026-12-31', now)).toBe(5);
  expect(daysToOpen('2026-12-26', now)).toBe(1);
});

it('열 수 있는 상대 편지 → 봉해진 것(가까운 날부터) → 나머지는 받은 순서', () => {
  const list = [
    letter('read', 20, { openedAt: 'x' }), letter('far', 30), letter('mineWaiting', 25, { mine: true }),
    letter('near', 28, { mine: true }), letter('ready', 24),
  ];
  expect(sortLetters(list, now).map((l) => l.id)).toEqual(['ready', 'near', 'far', 'read', 'mineWaiting']);
});

it('홈 카드는 상대 편지만 본다 — 열 수 있는 것, 없으면 가장 먼저 열릴 것, 다 읽었으면 없음', () => {
  expect(homeLetter([letter('far', 30), letter('ready', 24)], now)?.id).toBe('ready');
  expect(homeLetter([letter('mine', 27, { mine: true }), letter('far', 30)], now)?.id).toBe('far');
  expect(homeLetter([letter('mine', 24, { mine: true }), letter('read', 20, { openedAt: 'x' })], now)).toBeNull();
});

it('다음에 열릴 때까지 남은 시간', () => {
  expect(msToNextOpen([letter('far', 30), letter('near', 27), letter('old', 20)], now)).toBe(9 * 3600 * 1000);
  expect(msToNextOpen([letter('old', 20)], now)).toBeNull();
});
