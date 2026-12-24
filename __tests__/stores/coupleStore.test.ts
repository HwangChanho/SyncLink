/** 연결 고르기와, 연결이 바뀔 때 기기에 읽어 둔 일정·할 일 버리기 — 다른 상대·끊은 상대의 일정이 화면에 남지 않게 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as coupleService from '@/services/coupleService';
import type { CoupleSummary } from '@/services/coupleService';
import { listEndedCouples } from '@/services/coupleEndService';
import { getEventsInRange } from '@/services/eventService';
import { hiddenSpaces } from '@/lib/currentCouple';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';
import { useEventStore } from '@/stores/eventStore';
import { useTodoStore } from '@/stores/todoStore';
import type { EventSummary } from '@/types';

jest.mock('@/services/coupleService');
jest.mock('@/services/coupleEndService');
jest.mock('@/services/eventService');

const getMyCouples = jest.mocked(coupleService.getMyCouples);
const WAITING = { spaceId: 'w', partner: null } as unknown as CoupleSummary;
/** 상대가 있는 연결 하나 */
const linked = (id: string) => ({ spaceId: id, partner: { id: `u-${id}`, nickname: id, avatarUrl: null } }) as unknown as CoupleSummary;
const cached = () => Object.keys(useEventStore.getState().eventsByDate).length + useEventStore.getState().fetchedDateKeys.size + useTodoStore.getState().todos.length;
const { refresh, selectCouple, reset } = useCoupleStore.getState();
const current = () => useCoupleStore.getState().couple?.spaceId;
/** 읽어 둔 일정·할 일이 있는 상태로 */
const fillCache = () => {
  useEventStore.setState({ eventsByDate: { '2026-12-21': [{ id: 'e' } as EventSummary] }, fetchedDateKeys: new Set(['2026-12-21']) });
  useTodoStore.setState({ todos: [{ id: 't' }] as never });
};

beforeEach(async () => {
  await AsyncStorage.clear();
  jest.mocked(listEndedCouples).mockResolvedValue([]);
  reset();
  fillCache();
});

describe('coupleStore 읽어 둔 일정', () => {
  it('처음 읽을 때와 같은 커플을 다시 읽을 때는 그대로 둔다', async () => {
    getMyCouples.mockResolvedValue({ linked: [linked('a')], waiting: null });
    await refresh();
    await refresh();
    expect(cached()).toBe(3);
  });

  it('끊긴 것을 알게 되면 버린다', async () => {
    getMyCouples.mockResolvedValueOnce({ linked: [linked('a')], waiting: null }).mockResolvedValueOnce({ linked: [], waiting: null });
    await refresh();
    await refresh();
    expect(cached()).toBe(0);
  });

  it('지난 기록을 못 읽으면 «커플 없음»으로 단정하지 않는다', async () => {
    getMyCouples.mockResolvedValue({ linked: [], waiting: null });
    jest.mocked(listEndedCouples).mockRejectedValue(new Error('offline'));
    await refresh();
    expect(useCoupleStore.getState().state).toBe('error');
  });
});

describe('coupleStore 상대가 여럿일 때', () => {
  it('상대를 바꾸면 앞 상대의 공간을 숨기고 읽어 둔 것을 버리고, 고른 상대를 기기에 남긴다', async () => {
    getMyCouples.mockResolvedValue({ linked: [linked('b'), linked('a')], waiting: WAITING });
    await refresh();
    expect(current()).toBe('b');
    expect([...hiddenSpaces()]).toEqual(['a']);
    fillCache();
    await selectCouple('a');
    expect(current()).toBe('a');
    expect([...hiddenSpaces()]).toEqual(['b']);
    expect(cached()).toBe(0);
    expect(await AsyncStorage.getItem('@uriharu/current-couple')).toBe('a');
    await refresh();
    expect(current()).toBe('a');
  });

  it('새 상대가 생겨도 보고 있던 상대와 읽어 둔 것은 그대로다', async () => {
    getMyCouples.mockResolvedValueOnce({ linked: [linked('old')], waiting: WAITING });
    await refresh();
    getMyCouples.mockResolvedValue({ linked: [linked('new'), linked('old')], waiting: null });
    await refresh();
    expect(current()).toBe('old');
    expect([...hiddenSpaces()]).toEqual(['new']);
    expect(cached()).toBe(3);
  });

  it('모르는 공간을 고르면 다시 읽어 보고, 그래도 없으면 그대로 둔다', async () => {
    getMyCouples.mockResolvedValueOnce({ linked: [linked('x')], waiting: null });
    await refresh();
    getMyCouples.mockResolvedValue({ linked: [linked('y'), linked('x')], waiting: null });
    await selectCouple('y');
    expect(current()).toBe('y');
    await selectCouple('gone');
    expect(current()).toBe('y');
  });

  it('전에 보던 상대로 돌아오면 그 상대 것만 먼저 보이고(다시 읽게 «읽은 날»은 비움), 로그아웃하면 남지 않는다', async () => {
    getMyCouples.mockResolvedValue({ linked: [linked('b'), linked('a')], waiting: null });
    await refresh();
    fillCache();
    await selectCouple('a');
    expect(cached()).toBe(0);
    useTodoStore.setState({ todos: [{ id: 'a의 할 일' }] as never });
    await selectCouple('b');
    expect(useTodoStore.getState().todos.map((x) => x.id)).toEqual(['t']);
    expect(Object.keys(useEventStore.getState().eventsByDate)).toEqual(['2026-12-21']);
    expect(useEventStore.getState().fetchedDateKeys.size).toBe(0);
    reset();
    await refresh();
    await selectCouple('a');
    expect(cached()).toBe(0);
  });

  it('읽는 사이 상대를 바꾸면 앞 상대의 일정을 버리고 다시 읽는다', async () => {
    getMyCouples.mockResolvedValue({ linked: [linked('q'), linked('p')], waiting: null });
    await refresh();
    useAuthStore.setState({ isAuthenticated: true, isLoading: false });
    const day = new Date(2026, 11, 24);
    const event = (id: string) => ({ id, startAt: day, endAt: day, allDay: true, repeatType: 'none' }) as unknown as EventSummary;
    jest.mocked(getEventsInRange)
      .mockImplementationOnce(async () => { await selectCouple('p'); return [event('q의 일정')]; })
      .mockResolvedValueOnce([event('p의 일정')]);
    await useEventStore.getState().fetchEvents({ start: day, end: day }, { force: true });
    const ids = Object.values(useEventStore.getState().eventsByDate).flat().map((e) => e.id);
    expect(ids).toEqual(['p의 일정']);
    expect(useEventStore.getState().isFetching).toBe(false);
  });
});
