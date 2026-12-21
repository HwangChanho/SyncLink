/** 숫자 잠금 바꾸기 — 현재 번호를 맞혀야 새 번호를 받는다(빌린 사람이 번호를 바꿔 주인을 막지 못하게) */
const mockVerify = jest.fn(async (pin: string) => pin === '1234');
const mockSet = jest.fn(async (_pin: string) => undefined);
jest.mock('@/services/pinLockService', () => ({
  hasPin: async () => true, clearPin: async () => undefined,
  verifyPin: (pin: string) => mockVerify(pin), setPin: (pin: string) => mockSet(pin),
}));
jest.mock('react-native-safe-area-context', () => ({ ...jest.requireActual('react-native-safe-area-context'), useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import PinSettingsScreen from '@/app/settings/pin';

/** 숫자판을 차례로 누른다 — 네 번째 자리 뒤에 결과가 다음 틱에 온다 */
async function type(view: ReturnType<typeof render>, pin: string) {
  for (const digit of pin) fireEvent.press(view.getByLabelText(digit));
  await act(async () => { await new Promise((done) => setTimeout(done, 5)); });
}

it('틀린 현재 번호로는 새 번호를 넣을 수 없고, 맞히면 바꿀 수 있다', async () => {
  const view = render(<PinSettingsScreen />);
  fireEvent.press(await waitFor(() => view.getByTestId('pin-change')));

  await type(view, '0000');
  await type(view, '5678'); // 아직 현재 번호를 묻는 중이라 이것도 틀린 번호로 센다
  expect(mockVerify.mock.calls.map(([pin]) => pin)).toEqual(['0000', '5678']);
  expect(mockSet).not.toHaveBeenCalled();

  await type(view, '1234');
  await type(view, '5678');
  await type(view, '5678');
  expect(mockSet).toHaveBeenCalledWith('5678');
});
