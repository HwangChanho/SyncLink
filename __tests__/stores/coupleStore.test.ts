/** 연결이 바뀌면 기기에 읽어 둔 일정·할 일을 버린다 — 끊은 뒤 상대 일정이 화면에 남지 않게 */
import * as coupleService from '@/services/coupleService';
import type { CoupleSummary } from '@/services/coupleService';
import { listEndedCouples } from '@/services/coupleEndService';
import { useCoupleStore } from '@/stores/coupleStore';
import { useEventStore } from '@/stores/eventStore';
import { useTodoStore } from '@/stores/todoStore';
import type { EventSummary } from '@/types';

jest.mock('@/services/coupleService');
jest.mock('@/services/coupleEndService');

const getMyCouple = jest.mocked(coupleService.getMyCouple);
const COUPLE = { spaceId: 's1', partner: null } as unknown as CoupleSummary;
const cached = () => Object.keys(useEventStore.getState().eventsByDate).length + useEventStore.getState().fetchedDateKeys.size + useTodoStore.getState().todos.length;

beforeEach(() => {
  jest.mocked(listEndedCouples).mockResolvedValue([]);
  useCoupleStore.setState({ couple: null, ended: [], state: 'idle' });
  useEventStore.setState({ eventsByDate: { '2026-12-21': [{ id: 'e' } as EventSummary] }, fetchedDateKeys: new Set(['2026-12-21']) });
  useTodoStore.setState({ todos: [{ id: 't' }] as never });
});

describe('coupleStore 읽어 둔 일정', () => {
  it('처음 읽을 때와 같은 커플을 다시 읽을 때는 그대로 둔다', async () => {
    getMyCouple.mockResolvedValue(COUPLE);
    await useCoupleStore.getState().refresh();
    await useCoupleStore.getState().refresh();
    expect(cached()).toBe(3);
  });

  it('끊긴 것을 알게 되면 버린다', async () => {
    getMyCouple.mockResolvedValueOnce(COUPLE).mockResolvedValueOnce(null);
    await useCoupleStore.getState().refresh();
    await useCoupleStore.getState().refresh();
    expect(cached()).toBe(0);
  });

  it('지난 기록을 못 읽으면 «커플 없음»으로 단정하지 않는다', async () => {
    getMyCouple.mockResolvedValue(null);
    jest.mocked(listEndedCouples).mockRejectedValue(new Error('offline'));
    await useCoupleStore.getState().refresh();
    expect(useCoupleStore.getState().state).toBe('error');
  });
});
