/** useDrawTogether — 상대가 있을 때만 말하고, 온 말로 상대 획·바탕을 맞춘다(103) */
import { act, renderHook } from '@testing-library/react-native';
import { useDrawTogether } from '@/hooks/useDrawTogether';
import type { RoomMessage } from '@/lib/drawRoom';
import type { Stroke } from '@/lib/drawing';

const mockSay = jest.fn();
const mockClose = jest.fn();
let on: { message: (m: RoomMessage) => void; here: (h: boolean) => void };
jest.mock('@/services/coupleDrawRoomService', () => ({
  openDrawRoom: (_s: string, _m: string, handlers: typeof on) => { on = handlers; return { say: mockSay, close: mockClose }; },
}));

jest.mock('expo-router', () => ({ useFocusEffect: (f: () => void) => jest.requireActual<typeof import('react')>('react').useEffect(f, [f]) }));

const s = (n: number): Stroke => ({ c: 0, w: 1, p: [n, n] });
const onSent = jest.fn();
const setup = (first: string | null = null) => renderHook(
  ({ mine }: { mine: Stroke[] }) => useDrawTogether('space', 'me', mine, first, onSent), { initialProps: { mine: [] as Stroke[] } });

beforeEach(() => { jest.useFakeTimers(); jest.clearAllMocks(); });
afterEach(() => jest.useRealTimers());

it('상대가 없으면 말하지 않고, 들어오면 지금까지를 한 번에 알린다', () => {
  const h = setup('p1');
  act(() => h.result.current.tellLive(s(1)));
  h.rerender({ mine: [s(1)] });
  expect(mockSay).not.toHaveBeenCalled();
  act(() => on.here(true));
  expect(h.result.current.together).toBe(true);
  expect(mockSay).toHaveBeenCalledWith({ k: 'sync', s: [s(1)], photo: { id: 'p1', rev: 1 } });
});

it('긋는 점은 80ms 마다 새로 생긴 것만, 손을 떼면 획 하나', () => {
  const h = setup();
  act(() => on.here(true));
  mockSay.mockClear();
  act(() => {
    h.result.current.tellLive({ c: 1, w: 1, p: [1, 1] });
    h.result.current.tellLive({ c: 1, w: 1, p: [1, 1, 2.4, 2] });
    h.result.current.tellLive({ c: 1, w: 1, p: [1, 1, 2.4, 2, 3, 3] });
  });
  expect(mockSay.mock.calls).toEqual([[{ k: 'live', c: 1, w: 1, o: 0, p: [1, 1] }]]);
  act(() => { jest.advanceTimersByTime(80); });
  expect(mockSay).toHaveBeenLastCalledWith({ k: 'live', c: 1, w: 1, o: 2, p: [2, 2, 3, 3] });
  h.rerender({ mine: [s(3)] });
  expect(mockSay).toHaveBeenLastCalledWith({ k: 'add', n: 0, s: s(3) });
  // 다음 획은 처음부터
  act(() => h.result.current.tellLive(s(9)));
  expect(mockSay).toHaveBeenLastCalledWith({ k: 'live', c: 0, w: 1, o: 0, p: [9, 9] });
});

it('상대 획을 받고, 어긋나면 다시 달라고 하고, ask 에는 전부 답한다', () => {
  const h = setup();
  act(() => on.here(true));
  act(() => on.message({ k: 'add', n: 0, s: s(1) }));
  expect(h.result.current.theirs.strokes).toEqual([s(1)]);
  act(() => on.message({ k: 'add', n: 5, s: s(2) }));
  expect(mockSay).toHaveBeenLastCalledWith({ k: 'ask' });
  act(() => on.message({ k: 'ask' }));
  expect(mockSay).toHaveBeenLastCalledWith({ k: 'sync', s: [], photo: { id: null, rev: 0 } });
});

it('바탕은 나중에 고른 것 · 보냄은 화면에 알린다 · 떠나면 닫는다', () => {
  const h = setup();
  act(() => on.here(true));
  act(() => on.message({ k: 'photo', photo: { id: 'x', rev: 4 } }));
  expect(h.result.current.photoId).toBe('x');
  act(() => h.result.current.setPhotoId(null));
  expect(mockSay).toHaveBeenLastCalledWith({ k: 'photo', photo: { id: null, rev: 5 } });
  act(() => on.message({ k: 'sync', s: [], photo: { id: 'old', rev: 2 } }));
  expect(h.result.current.photoId).toBeNull();
  act(() => on.message({ k: 'sent' }));
  expect(onSent).toHaveBeenCalledTimes(1);
  act(() => h.result.current.tellLeft());
  expect(mockSay).toHaveBeenLastCalledWith({ k: 'sync', s: [], photo: { id: null, rev: 5 } });
  h.unmount();
  expect(mockClose).toHaveBeenCalled();
});
