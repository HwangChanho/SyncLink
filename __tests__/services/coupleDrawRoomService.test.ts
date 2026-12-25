/** 함께 그리기 통로 — 두 겹으로 열리면 앞 것을 닫고, 닫힌 뒤에 새로 연다(103) */
import { openDrawRoom } from '@/services/coupleDrawRoomService';

const mockLog: string[] = [];
let mockBusy = 0;
const mockConnect = jest.fn();
let mockStatus: (status: string) => void = () => undefined;
jest.mock('@/lib/supabase', () => ({
  supabase: {
    realtime: { setAuth: jest.fn(async () => undefined), isDisconnecting: () => mockBusy-- > 0, connect: () => mockConnect() },
    channel: () => {
      mockLog.push('open');
      const c = { on: () => c, subscribe: (f: (status: string) => void) => { mockStatus = f; return c; }, send: jest.fn(), track: jest.fn(), presenceState: () => ({}) };
      return c;
    },
    removeChannel: async () => { mockLog.push('closing'); await Promise.resolve(); mockLog.push('closed'); },
  },
}));
jest.mock('@/services/space/_internals', () => ({ supa: {} }));

const on = { message: jest.fn(), here: jest.fn() };
const flush = () => new Promise((r) => setTimeout(r, 200));

it('두 번째 화면이 열면 첫 통로를 다 닫은 뒤 하나만 연다', async () => {
  mockBusy = 2; // 소켓이 끊기는 중이면 기다린다
  const first = openDrawRoom('s', 'me', on);
  await flush();
  const second = openDrawRoom('s', 'me', on);
  await flush();
  first.close(); // 이미 닫혔다 — 두 번째 것을 건드리지 않는다
  await flush();
  expect(mockLog).toEqual(['open', 'closing', 'closed', 'open']);
  second.close();
  await flush();
  expect(mockLog.slice(4)).toEqual(['closing', 'closed']);
});

it('소켓이 끊기면 다시 잇고, 닫은 뒤에는 잇지 않는다(홈에서 들어올 때 홈의 통로와 함께 끊기던 결함)', async () => {
  const room = openDrawRoom('s', 'me', on);
  await flush();
  mockStatus('SUBSCRIBED');
  await flush();
  expect(mockConnect).not.toHaveBeenCalled();
  mockStatus('CHANNEL_ERROR');
  await flush();
  expect(on.here).toHaveBeenLastCalledWith(false);
  expect(mockConnect).toHaveBeenCalledTimes(1);
  room.close();
  mockStatus('CLOSED');
  await flush();
  expect(mockConnect).toHaveBeenCalledTimes(1);
});
