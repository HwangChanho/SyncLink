/**
 * drawRoom — 함께 그리기 통로에서 오가는 말과, 상대 말을 듣고 상대 획을 고치는 계산(103).
 *
 * 획은 주인이 있다: 내 획은 내가, 상대 획은 상대가 고친다. 그래서 받는 쪽은 «상대 획» 하나만 맞추면 된다.
 * 말이 빠지거나 순서가 어긋나면 ask 로 전부(sync)를 다시 받는다.
 */
import type { Stroke } from './drawing';

/** 바탕 사진 — 둘 중 누구나 바꾼다. rev 가 큰 쪽이 이긴다(폰마다 시계가 달라 시각은 쓰지 않는다) */
export interface RoomPhoto {
  /** 사진 id. null = 빈 종이 */
  id: string | null;
  rev: number;
}

/** 통로에서 오가는 말 */
export type RoomMessage =
  /** 긋는 중 — 이번 획의 o 번째 값부터 새 점들 */
  | { k: 'live'; c: number; w: number; o: number; p: number[] }
  /** 긋던 획을 버림(종이가 가득 참) */
  | { k: 'drop' }
  /** 획 하나를 다 그음 — n = 그 전까지의 내 획 수 */
  | { k: 'add'; n: number; s: Stroke }
  /** 내 획 전부와 바탕 — 들어왔을 때 · 지우기 · 되돌리기 */
  | { k: 'sync'; s: Stroke[]; photo: RoomPhoto }
  | { k: 'photo'; photo: RoomPhoto }
  /** 전부 다시 보내 달라 */
  | { k: 'ask' }
  /** 둘의 그림을 보냈다 — 이 종이는 끝 */
  | { k: 'sent' };

/** 상대가 그린 것 */
export interface Theirs {
  strokes: Stroke[];
  /** 지금 긋는 획 */
  live: Stroke | null;
}

export const EMPTY_THEIRS: Theirs = { strokes: [], live: null };

/**
 * 상대의 말 하나를 반영한다.
 * @returns 바뀐 상대 획. 바뀐 것이 없으면 받은 것 그대로, 순서가 어긋나 다시 받아야 하면 null
 */
export function hear(theirs: Theirs, m: RoomMessage): Theirs | null {
  switch (m.k) {
    case 'live': {
      if (m.o === 0) return { ...theirs, live: { c: m.c, w: m.w, p: m.p } };
      // 앞부분을 못 들었으면 기다린다 — 다 그으면 add 로 온전한 획이 온다
      if (theirs.live?.p.length !== m.o) return theirs;
      return { ...theirs, live: { ...theirs.live, p: [...theirs.live.p, ...m.p] } };
    }
    case 'drop':
      return { ...theirs, live: null };
    case 'add':
      return m.n === theirs.strokes.length ? { strokes: [...theirs.strokes, m.s], live: null } : null;
    case 'sync':
      return { strokes: m.s, live: null };
    default:
      return theirs;
  }
}

/** 두 바탕 중 남길 것 — 동시에 골랐으면(rev 같음) id 가 뒤인 쪽. 두 폰이 같은 답을 낸다 */
export function laterPhoto(a: RoomPhoto, b: RoomPhoto): RoomPhoto {
  if (a.rev !== b.rev) return a.rev > b.rev ? a : b;
  return (a.id ?? '') >= (b.id ?? '') ? a : b;
}

/**
 * 내 획이 바뀐 것을 상대에게 알릴 말. 하나 더 그은 것이면 그 획만, 아니면(지우기·되돌리기) 전부.
 */
export function tellChange(before: Stroke[], after: Stroke[], photo: RoomPhoto): RoomMessage {
  const last = after[after.length - 1];
  if (last && after.length === before.length + 1 && before.every((s, i) => s === after[i])) {
    return { k: 'add', n: before.length, s: last };
  }
  return { k: 'sync', s: after, photo };
}
