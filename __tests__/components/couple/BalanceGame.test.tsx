/**
 * 둘 중 하나 — 한 번 눌러 고르기, 열림, 실패 되돌리기, 서버 준비 전 숨김.
 */
import { AppState } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { BalanceGame } from '@/components/couple/BalanceGame';
import { showAlert } from '@/lib/webAlert';
import { getBalance, pickBalance, setSpicy } from '@/services/coupleBalanceService';

jest.mock('expo-router', () => ({ useFocusEffect: (cb: () => void) => jest.requireActual('react').useEffect(cb, [cb]) }));
jest.mock('@/services/coupleBalanceService', () => ({ getBalance: jest.fn(), pickBalance: jest.fn(), setSpicy: jest.fn() }));
jest.mock('@/lib/webAlert', () => ({ showAlert: jest.fn() }));
const get = getBalance as jest.Mock;
const save = pickBalance as jest.Mock;

const spicySave = setSpicy as jest.Mock;
const ask = showAlert as jest.Mock;

const fresh = { round: 1, mine: null, partnerPicked: false, last: null, spicyMine: false, spicyOn: false };
const selected = (side: 0 | 1) => screen.getByTestId(`couple-balance-${side}`).props.accessibilityState.selected;
beforeEach(() => { get.mockReset().mockResolvedValue(fresh); save.mockReset().mockResolvedValue(undefined); spicySave.mockReset().mockResolvedValue(undefined); ask.mockReset(); });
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

it('매운맛은 성인 확인을 눌러야 켜지고, 상대를 기다린다고 알린다', async () => {
  show();
  await screen.findByTestId('couple-balance');
  fireEvent(screen.getByTestId('couple-balance-spicy'), 'valueChange', true);
  expect(spicySave).not.toHaveBeenCalled();
  const buttons = ask.mock.calls[0][2] as { style?: string; onPress?: () => void }[];
  expect(buttons.find((b) => b.style === 'cancel')?.onPress).toBeUndefined();
  get.mockResolvedValue({ ...fresh, spicyMine: true });
  await act(async () => { buttons.find((b) => b.style !== 'cancel')?.onPress?.(); });
  expect(spicySave).toHaveBeenCalledWith('s1', true);
  expect(screen.getByTestId('couple-balance-spicy-wait')).toBeTruthy();
});

it('매운맛 문제가 보이는 동안 화면에 알리고, 끄면 확인 없이 바로 사라진다', async () => {
  get.mockResolvedValue({ ...fresh, round: 1001, spicyMine: true, spicyOn: true });
  const shown = jest.fn();
  render(<BalanceGame spaceId="s1" partnerName="도윤" onSpicyShown={shown} />);
  await screen.findByTestId('couple-balance');
  expect(shown).toHaveBeenLastCalledWith(true);
  get.mockRejectedValue(new Error('offline')); // 끈 뒤 다시 읽지 못해도 매운맛이 남지 않는다
  await act(async () => { fireEvent(screen.getByTestId('couple-balance-spicy'), 'valueChange', false); });
  expect(ask).not.toHaveBeenCalled();
  expect(spicySave).toHaveBeenCalledWith('s1', false);
  expect(screen.queryByTestId('couple-balance')).toBeNull();
  expect(shown).toHaveBeenLastCalledWith(false);
});

it('문제를 다 풀어도 매운맛 스위치는 남아 끌 수 있다', async () => {
  get.mockResolvedValue({ ...fresh, round: 61, spicyMine: true });
  show();
  await screen.findByTestId('couple-balance');
  expect(screen.queryByTestId('couple-balance-0')).toBeNull();
  await act(async () => { fireEvent(screen.getByTestId('couple-balance-spicy'), 'valueChange', false); });
  expect(spicySave).toHaveBeenCalledWith('s1', false);
});
