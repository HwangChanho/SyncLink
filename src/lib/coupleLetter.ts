/**
 * coupleLetter — «나중에 열리는 편지»(104)의 판정만. 서버 호출은 coupleLetterService.
 */
import { parseLocalDate } from './coupleDays';
import { dDayFromToday } from './relativeDate';

/** 글 길이 상한 — 104 의 check 와 같은 값 */
export const LETTER_MAX = 2000;

export interface CoupleLetter {
  id: string;
  /** 내가 썼나 */
  mine: boolean;
  /** 글 — 상대 편지는 내가 열기 전까지 null */
  body: string | null;
  /** 열리는 날 'YYYY-MM-DD'(보낸 사람 달력) */
  openOn: string;
  /** 실제로 열리는 시각 */
  openAt: Date;
  /** 상대가 처음 연 시각(아직이면 null) */
  openedAt: string | null;
}

/** sealed 봉해짐 · ready 열 수 있는데 아직 안 읽음 · read 읽음 */
export type LetterState = 'sealed' | 'ready' | 'read';

export function letterState(letter: CoupleLetter, now: Date): LetterState {
  if (letter.openedAt) return 'read';
  return letter.openAt.getTime() <= now.getTime() ? 'ready' : 'sealed';
}

/**
 * 열리는 날까지 남은 날. 봉해진 편지는 늘 1 이상이다 —
 * 시차가 있으면 내 달력으로는 그날인데 상대 쪽 0시가 아직 안 됐을 수 있다.
 */
export function daysToOpen(openOn: string, now: Date): number {
  const day = parseLocalDate(openOn);
  return Math.max(1, day ? dDayFromToday(day, now) : 1);
}

/** 화면 순서: 내가 열 수 있는 것 → 봉해진 것(가까운 날부터) → 나머지(받은 순서 그대로 = 새것부터) */
export function sortLetters(letters: readonly CoupleLetter[], now: Date): CoupleLetter[] {
  const rank = (l: CoupleLetter) => {
    const state = letterState(l, now);
    if (state === 'ready' && !l.mine) return 0;
    return state === 'sealed' ? 1 : 2;
  };
  return [...letters].sort((a, b) => {
    const diff = rank(a) - rank(b);
    if (diff !== 0) return diff;
    return rank(a) === 1 ? a.openAt.getTime() - b.openAt.getTime() : 0;
  });
}

/** 홈 카드에 보일 상대 편지 하나 — 열 수 있는 것이 먼저, 없으면 가장 먼저 열릴 것. 둘 다 없으면 null */
export function homeLetter(letters: readonly CoupleLetter[], now: Date): CoupleLetter | null {
  const first = sortLetters(letters.filter((l) => !l.mine), now)[0];
  return first && letterState(first, now) !== 'read' ? first : null;
}

/** 홈 카드의 편지 수 — 받아서 아직 안 연 것(봉해진 것 포함) · 내가 써서 아직 봉해져 있는 것 */
export function letterCounts(letters: readonly CoupleLetter[], now: Date): { received: number; sent: number } {
  return {
    received: letters.filter((l) => !l.mine && letterState(l, now) !== 'read').length,
    sent: letters.filter((l) => l.mine && letterState(l, now) === 'sealed').length,
  };
}

/** 다음 편지가 열릴 때까지 남은 ms — 켜 둔 화면이 그때 저절로 바뀌게. 봉해진 것이 없으면 null */
export function msToNextOpen(letters: readonly CoupleLetter[], now: Date): number | null {
  const waits = letters.map((l) => l.openAt.getTime() - now.getTime()).filter((ms) => ms > 0);
  return waits.length > 0 ? Math.min(...waits) : null;
}
