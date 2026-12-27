/**
 * 탭 이동 규칙 — «기다림»이 되는 순간 탭 전체가 치워지고, 다시 그려질 때 가려던 화면을 잊는다.
 * 그래서 앱을 켤 때 탭이 한 번 그려졌다 치워지거나, 쓰는 중에 기다림으로 돌아가면 안 된다
 * (12-21 재현: 위젯·링크로 질문 화면을 열면 0.5초 뒤 홈으로 갔다).
 */
import { act, renderHook } from '@testing-library/react-native';
import { useCoupleGate } from '@/hooks/useCoupleGate';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';
import * as coupleService from '@/services/coupleService';
import { listEndedCouples, type EndedCouple } from '@/services/coupleEndService';
import { takeInstallInvite } from '@/lib/coupleInvite';
import type { CoupleSummary } from '@/services/coupleService';
import type { UserRow } from '@/types';

jest.mock('@/services/coupleService');
jest.mock('@/services/coupleEndService');
jest.mock('@/lib/coupleInvite', () => ({
  readPendingInvite: jest.fn().mockResolvedValue(null), savePendingInvite: jest.fn(), clearPendingInvite: jest.fn(),
  takeInstallInvite: jest.fn().mockResolvedValue(null),
}));

const getMyCouples = jest.mocked(coupleService.getMyCouples);
const listEnded = jest.mocked(listEndedCouples);
const COUPLE = { spaceId: 's1', partner: null } as unknown as CoupleSummary;

beforeEach(() => {
  jest.mocked(takeInstallInvite).mockClear();
  useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: true });
  useCoupleStore.setState({ couple: null, ended: [], state: 'idle', pendingInvite: undefined });
  listEnded.mockResolvedValue([]);
});

describe('useCoupleGate', () => {
  it('로그인 확인이 끝나기 전에는 탭을 그리지 않는다', () => {
    const { result } = renderHook(() => useCoupleGate());
    expect(result.current).toEqual({ redirect: null, waiting: true });
  });

  it('로그인 안 한 사람은 확인이 끝나면 바로 탭', async () => {
    useAuthStore.setState({ isLoading: false });
    const { result } = renderHook(() => useCoupleGate());
    expect(result.current).toEqual({ redirect: null, waiting: false });
    await act(async () => undefined); // 초대를 찾아본 뒤에도 그대로
    expect(result.current).toEqual({ redirect: null, waiting: false });
  });

  it('초대로 앱을 새로 깐 사람은 로그인 전에도 수락 화면으로 — 로그인 확인이 끝나기 전에는 찾지 않는다', async () => {
    jest.mocked(takeInstallInvite).mockResolvedValueOnce('4K7P2Q');
    const { result } = renderHook(() => useCoupleGate());
    expect(takeInstallInvite).not.toHaveBeenCalled();
    await act(async () => { useAuthStore.setState({ isLoading: false }); });
    expect(result.current).toEqual({ redirect: '/couple/accept/4K7P2Q', waiting: false });
    expect(takeInstallInvite).toHaveBeenCalledWith(false);
  });

  it('로그인한 사람은 커플을 읽은 뒤에 탭 — 그 사이 탭이 그려졌다 치워지지 않는다', async () => {
    getMyCouples.mockResolvedValue({ linked: [], waiting: COUPLE });
    const seen: boolean[] = [];
    renderHook(() => { seen.push(useCoupleGate().waiting); });
    await act(async () => { useAuthStore.getState().setUser({ id: 'u1' } as UserRow); });
    expect(seen.at(-1)).toBe(false);
    expect(seen.lastIndexOf(true)).toBeLessThan(seen.indexOf(false));
  });

  it('커플이 없으면 시작 화면, 끊긴 지 90일이 안 된 기록이 있으면 지난 기록 화면', async () => {
    getMyCouples.mockResolvedValue({ linked: [], waiting: null });
    const { result } = renderHook(() => useCoupleGate());
    await act(async () => { useAuthStore.getState().setUser({ id: 'u1' } as UserRow); });
    expect(result.current.redirect).toBe('/couple/start');

    listEnded.mockResolvedValue([{ spaceId: 'old' } as EndedCouple]);
    await act(async () => { await useCoupleStore.getState().refresh(); });
    expect(result.current.redirect).toBe('/couple/ended');
  });

  it('못 읽은 뒤 다시 읽는 동안에도 탭을 치우지 않는다', async () => {
    getMyCouples.mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => useCoupleGate());
    await act(async () => { useAuthStore.getState().setUser({ id: 'u1' } as UserRow); });
    expect(result.current.waiting).toBe(false);

    getMyCouples.mockReturnValue(new Promise(() => undefined));
    act(() => { void useCoupleStore.getState().refresh(); });
    expect(result.current.waiting).toBe(false);
  });
});
