/** 함께 그리기 통로의 말(103) — 상대 획 맞추기 · 바탕 사진 겨루기 · 바뀐 것만 말하기 */
import { EMPTY_THEIRS, hear, laterPhoto, tellChange } from '@/lib/drawRoom';
import type { Stroke } from '@/lib/drawing';

const s = (x: number): Stroke => ({ c: 1, w: 1, p: [x, x] });
const paper = { id: null, rev: 0 };

describe('hear', () => {
  it('긋는 점은 이어 붙고, 앞을 놓쳤으면 온전한 획을 기다린다', () => {
    const one = hear(EMPTY_THEIRS, { k: 'live', c: 2, w: 0, o: 0, p: [1, 2] })!;
    const two = hear(one, { k: 'live', c: 2, w: 0, o: 2, p: [3, 4] })!;
    expect(two.live).toEqual({ c: 2, w: 0, p: [1, 2, 3, 4] });
    expect(hear(two, { k: 'live', c: 2, w: 0, o: 8, p: [9, 9] })).toBe(two);
    expect(hear(EMPTY_THEIRS, { k: 'live', c: 2, w: 0, o: 4, p: [9, 9] })).toBe(EMPTY_THEIRS);
  });
  it('다 그은 획이 오면 긋던 것을 걷고 더한다', () => {
    const t = hear({ strokes: [s(1)], live: s(2) }, { k: 'add', n: 1, s: s(2) });
    expect(t).toEqual({ strokes: [s(1), s(2)], live: null });
  });
  it('수가 어긋나면 다시 달라고 한다(null)', () => {
    expect(hear(EMPTY_THEIRS, { k: 'add', n: 3, s: s(1) })).toBeNull();
  });
  it('sync 는 전부 바꾸고, drop 은 긋던 것만 버린다', () => {
    expect(hear({ strokes: [s(1), s(2)], live: null }, { k: 'sync', s: [s(5)], photo: paper })!.strokes).toEqual([s(5)]);
    expect(hear({ strokes: [s(1)], live: s(2) }, { k: 'drop' })).toEqual({ strokes: [s(1)], live: null });
  });
});

describe('laterPhoto', () => {
  it('나중에 고른 쪽, 동시면 두 폰이 같은 답', () => {
    expect(laterPhoto({ id: 'a', rev: 1 }, { id: null, rev: 2 }).id).toBeNull();
    const x = { id: 'a', rev: 3 }; const y = { id: 'b', rev: 3 };
    expect(laterPhoto(x, y)).toEqual(laterPhoto(y, x));
  });
});

describe('tellChange', () => {
  const a = s(1); const b = s(2);
  it('하나 더 그으면 그 획만', () => expect(tellChange([a], [a, b], paper)).toEqual({ k: 'add', n: 1, s: b }));
  it('지우기·되돌리기는 전부', () => {
    expect(tellChange([a, b], [a], paper)).toEqual({ k: 'sync', s: [a], photo: paper });
    // 지운 것을 되돌려 하나 늘었지만 앞부분이 다르다
    expect(tellChange([b], [a, b], paper).k).toBe('sync');
  });
});
