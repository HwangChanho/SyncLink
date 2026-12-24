/** 일정을 열 때 어느 상대의 화면이 되는가(097) */
import { loadCouple } from '@/components/couple/event/eventScreen';
import { useCoupleStore } from '@/stores/coupleStore';
import type { CoupleSummary } from '@/services/coupleService';

jest.mock('expo-router', () => ({ router: {} }));
jest.mock('@/stores/coupleStore', () => {
  const { create } = jest.requireActual('zustand');
  return { useCoupleStore: create(() => ({})) };
});

const a = { spaceId: 'a' } as CoupleSummary;
const b = { spaceId: 'b' } as CoupleSummary;
const selectCouple = jest.fn(async () => undefined);
beforeEach(() => { selectCouple.mockClear(); useCoupleStore.setState({ state: 'ready', couple: a, couples: [a, b], selectCouple }); });

it('다른 상대와의 일정이면 그 상대로 바꾼다', async () => {
  expect(await loadCouple(['b'])).toBe(b);
  expect(selectCouple).toHaveBeenCalledWith('b');
});

it('지금 상대와의 일정·나만 보는 일정이면 그대로 둔다', async () => {
  expect(await loadCouple(['a'])).toBe(a);
  expect(await loadCouple([])).toBe(a);
  expect(selectCouple).not.toHaveBeenCalled();
});
