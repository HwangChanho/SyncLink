/**
 * 둘 중 하나 — 한 번 눌러 고르기, 열림, 실패 되돌리기, 서버 준비 전 숨김.
 */
import { AppState } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { BalanceGame } from '@/components/couple/BalanceGame';
import { getBalance, pickBalance } from '@/services/coupleBalanceService';

jest.mock('expo-router', () => ({ useFocusEffect: (cb: () => void) => jest.requireActual('react').useEffect(cb, [cb]) }));
jest.mock('@/services/coupleBalanceService', () => ({ getBalance: jest.fn(), pickBalance: jest.fn() }));
const get = getBalance as jest.Mock;
const save = pickBalance as jest.Mock;

const fresh = { round: 1, mine: null, partnerPicked: false, last: null };
const selected = (side: 0 | 1) => screen.getByTestId(`couple-balance-${side}`).props.accessibilityState.selected;
beforeEach(() => { get.mockReset().mockResolvedValue(fresh); save.mockReset().mockResolvedValue(undefined); });
const show = () => render(<BalanceGame spaceId="s1" partnerName="도윤" />);

it('한 번 누르면 저장하고, 상대를 기다린다', async () => {
  show();
  await screen.findByTestId('couple-balance');
  get.mockResolvedValue({ ...fresh, mine: 1 });
  await act(async () => { fireEvent.press(screen.getByTestId('couple-balance-1')); });
  expect(save).toHaveBeenCalledWith('s1', 1, 1);
  expect(selected(1)).toBe(true);
  expect(screen.getByTestId('couple-balance-line')).toBeTruthy();
});

it('상대가 먼저 골랐으면 고르는 즉시 열리고 더는 못 바꾼다', async () => {
  get.mockResolvedValue({ ...fresh, partnerPicked: true });
  show();
  await screen.findByTestId('couple-balance');
  get.mockResolvedValue({ round: 2, mine: null, partnerPicked: false, last: { round: 1, mine: 0, partner: 0, doneAt: new Date().toISOString() } });
  await act(async () => { fireEvent.press(screen.getByTestId('couple-balance-0')); });
  expect(screen.getByLabelText(/도윤/)).toBeTruthy();
  fireEvent.press(screen.getByTestId('couple-balance-1'));
  expect(save).toHaveBeenCalledTimes(1);
});

it('저장에 실패하면 되돌리고 알린다', async () => {
  save.mockRejectedValue(new Error('x'));
  show();
  await screen.findByTestId('couple-balance');
  await act(async () => { fireEvent.press(screen.getByTestId('couple-balance-0')); });
  expect(selected(0)).toBe(false);
  expect(screen.getByTestId('couple-balance-line')).toBeTruthy();
});

it('서버가 준비되지 않았으면 자리째 숨긴다', async () => {
  get.mockRejectedValue(new Error('PGRST202'));
  show();
  await waitFor(() => expect(get).toHaveBeenCalled());
  expect(screen.queryByTestId('couple-balance')).toBeNull();
});

it('그사이 상대가 골라 거절되면 오류 대신 열린 결과를 보여 준다', async () => {
  get.mockResolvedValue({ ...fresh, mine: 0 });
  save.mockRejectedValue(new Error('stale_round'));
  show();
  await screen.findByTestId('couple-balance');
  get.mockResolvedValue({ round: 2, mine: null, partnerPicked: false, last: { round: 1, mine: 0, partner: 0, doneAt: new Date().toISOString() } });
  await act(async () => { fireEvent.press(screen.getByTestId('couple-balance-1')); });
  expect(screen.getByTestId('couple-balance-line')).toHaveTextContent(/bal_same|통했어요/);
});

it('기다리는 동안 상대가 고르면 화면을 켜 둔 채로 열리고, 그 뒤에는 더 읽지 않는다', async () => {
  jest.useFakeTimers();
  try {
    get.mockResolvedValue({ ...fresh, mine: 0 });
    show();
    await act(async () => { await Promise.resolve(); });
    get.mockResolvedValue({ round: 2, mine: null, partnerPicked: false, last: { round: 1, mine: 0, partner: 0, doneAt: new Date().toISOString() } });
    await act(async () => { await jest.advanceTimersByTimeAsync(10_000); });
    expect(screen.getByLabelText(/도윤/)).toBeTruthy();
    const calls = get.mock.calls.length;
    await act(async () => { await jest.advanceTimersByTimeAsync(60_000); });
    expect(get).toHaveBeenCalledTimes(calls);
  } finally {
    jest.useRealTimers();
  }
});

it('저장하는 중이거나 앱이 뒤에 있으면 주기 읽기를 쉰다', async () => {
  jest.useFakeTimers();
  const before = AppState.currentState;
  try {
    get.mockResolvedValue({ ...fresh, mine: 0 });
    show();
    await act(async () => { await Promise.resolve(); });
    // 다른 칸으로 바꾸는 저장이 늦어지는 동안 옛 값을 읽어 오지 않는다
    let finish = () => undefined as void;
    save.mockReturnValue(new Promise<void>((resolve) => { finish = resolve; }));
    await act(async () => { fireEvent.press(screen.getByTestId('couple-balance-1')); });
    await act(async () => { await jest.advanceTimersByTimeAsync(10_000); });
    expect(selected(1)).toBe(true);
    get.mockResolvedValue({ ...fresh, mine: 1 });
    await act(async () => { finish(); await Promise.resolve(); });
    const calls = get.mock.calls.length;
    AppState.currentState = 'background';
    await act(async () => { await jest.advanceTimersByTimeAsync(30_000); });
    expect(get).toHaveBeenCalledTimes(calls);
  } finally {
    AppState.currentState = before;
    jest.useRealTimers();
  }
});
