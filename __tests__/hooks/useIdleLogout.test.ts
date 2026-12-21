/** 웹 자동 로그아웃 — 켜 둔 브라우저 탭이 휴대폰까지 로그아웃시키던 결함(12-21) */
import { Platform } from 'react-native';
import { renderHook } from '@testing-library/react-native';
import { useIdleLogout } from '@/hooks/useIdleLogout';
import { supabase } from '@/lib/supabase';

jest.mock('@/lib/supabase', () => ({ supabase: { auth: { signOut: jest.fn(() => Promise.resolve({ error: null })) } } }));

it('가만히 두면 이 브라우저만 로그아웃한다 — 휴대폰 로그인은 그대로', () => {
  jest.useFakeTimers();
  const before = Platform.OS;
  Platform.OS = 'web';
  // jest 는 네이티브 환경이라 브라우저의 것 몇 가지를 흉내 낸다
  Object.assign(window, { addEventListener: jest.fn(), removeEventListener: jest.fn(), localStorage: { getItem: () => null, setItem: jest.fn() } });

  const { unmount } = renderHook(() => useIdleLogout(1000));
  jest.advanceTimersByTime(1000);
  expect(supabase.auth.signOut).toHaveBeenCalledWith({ scope: 'local' });

  unmount();
  Platform.OS = before;
  jest.useRealTimers();
});
