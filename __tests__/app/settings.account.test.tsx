/**
 * 계정 화면(src/app/settings/account.tsx) — 확인 시트 시험 (12-22).
 *
 * 왜: 예전 화면은 showAlert 로 물어서 웹에서는 브라우저 기본 확인 창(window.confirm)이 떴다.
 *     LEAD «로그아웃 창 고쳐» → 일정 삭제처럼 크레용 시트로 묻는다.
 * 잠그는 것:
 *   1. 로그아웃·탈퇴를 눌러도 OS/브라우저 알림 창(Alert.alert)을 쓰지 않는다
 *   2. 시트의 확인을 눌러야만 로그아웃된다 · 취소하면 아무 일도 없다
 *   3. 탈퇴는 두 번 확인한 뒤에만 지운다
 *   4. 실패하면 알림 창 대신 화면에 한 줄로 알린다
 */

// 안전 영역: 네이티브 값이 없어도 되게 단순한 View 로
jest.mock('react-native-safe-area-context', () => {
  const mockReact = require('react');
  return {
    SafeAreaView: ({ children }: { children: unknown }) => mockReact.createElement('View', null, children),
    useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
  };
});

// 로그아웃·탈퇴는 서버에 닿으므로 가짜로
jest.mock('@/services/authService', () => ({
  signOut: jest.fn(),
  deleteAccount: jest.fn(),
}));

// 로그인한 사람 한 명과 setUser
const mockSetUser = jest.fn();
jest.mock('@/stores/authStore', () => ({
  useAuthStore: () => ({
    user: { id: 'u-1', nickname: '도윤', email: 'me@example.com' },
    setUser: mockSetUser,
  }),
}));

jest.mock('@/lib/errorLogger', () => ({ logError: jest.fn(() => Promise.resolve()) }));

import React from 'react';
import { Alert } from 'react-native';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import AccountScreen from '@/app/settings/account';
import { deleteAccount, signOut } from '@/services/authService';

describe('계정 화면 확인 시트', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  });

  it('로그아웃: 알림 창 없이 시트가 뜨고, 시트에서 확인해야 로그아웃된다', async () => {
    jest.mocked(signOut).mockResolvedValue(undefined);
    const screen = render(<AccountScreen />);

    fireEvent.press(screen.getByTestId('settings-account-logout'));
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(screen.getByText('로그아웃할까요?')).toBeTruthy();
    expect(signOut).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId('settings-account-logout-confirm'));
    await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
    expect(mockSetUser).toHaveBeenCalledWith(null);
  });

  it('로그아웃: 취소하면 시트가 닫히고 로그아웃하지 않는다', () => {
    const screen = render(<AccountScreen />);
    fireEvent.press(screen.getByTestId('settings-account-logout'));
    fireEvent.press(screen.getByTestId('settings-account-cancel'));
    expect(screen.queryByTestId('settings-account-logout-confirm')).toBeNull();
    expect(signOut).not.toHaveBeenCalled();
  });

  it('로그아웃 실패: 알림 창 대신 화면에 한 줄로 알린다', async () => {
    jest.mocked(signOut).mockRejectedValue(new Error('network'));
    const screen = render(<AccountScreen />);
    fireEvent.press(screen.getByTestId('settings-account-logout'));
    fireEvent.press(screen.getByTestId('settings-account-logout-confirm'));
    expect(await screen.findByTestId('settings-account-notice')).toBeTruthy();
    expect(screen.getByText('로그아웃에 실패했습니다.')).toBeTruthy();
    expect(Alert.alert).not.toHaveBeenCalled();
    expect(mockSetUser).not.toHaveBeenCalled();
  });

  it('탈퇴: 두 번 확인한 뒤에만 지운다', async () => {
    jest.mocked(deleteAccount).mockResolvedValue(undefined);
    const screen = render(<AccountScreen />);

    fireEvent.press(screen.getByTestId('settings-account-delete'));
    expect(Alert.alert).not.toHaveBeenCalled();
    // 첫 번째 확인 — 무엇이 지워지는지 보여 준다
    fireEvent.press(screen.getByTestId('settings-account-delete-next'));
    expect(deleteAccount).not.toHaveBeenCalled();

    // 두 번째 확인 — 이때 처음으로 지운다
    fireEvent.press(screen.getByTestId('settings-account-delete-confirm'));
    await waitFor(() => expect(deleteAccount).toHaveBeenCalledTimes(1));
    expect(mockSetUser).toHaveBeenCalledWith(null);
  });
});
