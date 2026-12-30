/** 켤 때 지난번 값으로 먼저 그리기 — 서버가 먼저 답했으면 덮지 않고, 로그아웃 뒤엔 남지 않는다 */
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useBootSnapshot } from '@/hooks/useBootSnapshot';
import { clearBootSnapshot, readBootSnapshot, saveBootSnapshot, type BootSnapshot } from '@/lib/bootSnapshot';
import { hiddenSpaces } from '@/lib/currentCouple';
import { sessionStorage } from '@/lib/supabase';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';

jest.mock('@/lib/supabase', () => {
  const box = new Map<string, string>();
  return {
    supabase: {},
    sessionStorage: {
      getItem: jest.fn(async (k: string) => box.get(k) ?? null),
      setItem: jest.fn(async (k: string, v: string) => { box.set(k, v); }),
      removeItem: jest.fn(async (k: string) => { box.delete(k); }),
    },
  };
});

const couple = (id: string) => ({ spaceId: id, partner: { id: 'u-' + id, nickname: id, avatarUrl: null } });
const seen = { user: { id: 'me' }, couple: couple('a'), couples: [couple('a'), couple('b')], waiting: null } as unknown as BootSnapshot;

beforeEach(async () => {
  await clearBootSnapshot();
  useCoupleStore.getState().reset();
  useAuthStore.setState({ user: null, isAuthenticated: false, isLoading: true });
});

it('지난번 연결과 프로필로 바로 채우고, 다른 상대의 일정은 가린다', async () => {
  await saveBootSnapshot(seen);
  renderHook(() => useBootSnapshot());
  await waitFor(() => expect(useAuthStore.getState().isAuthenticated).toBe(true));
  expect(useCoupleStore.getState()).toMatchObject({ state: 'ready', couple: { spaceId: 'a' } });
  expect(hiddenSpaces()).toContain('b');
});

it('서버가 먼저 로그아웃이라고 답했으면 덮지 않는다', async () => {
  await saveBootSnapshot(seen);
  useAuthStore.getState().setUser(null);
  renderHook(() => useBootSnapshot());
  await act(async () => { await Promise.resolve(); });
  expect(useAuthStore.getState().user).toBeNull();
});

it('연결이 끊기면 지우고, 같은 값은 다시 쓰지 않는다', async () => {
  renderHook(() => useBootSnapshot());
  act(() => { useCoupleStore.getState().restore(seen); useAuthStore.getState().setUser(seen.user); });
  await waitFor(async () => expect((await readBootSnapshot())?.couple.spaceId).toBe('a'));
  const writes = jest.mocked(sessionStorage.setItem).mock.calls.length;
  act(() => useAuthStore.getState().setUser({ ...seen.user }));
  expect(jest.mocked(sessionStorage.setItem).mock.calls.length).toBe(writes);
  act(() => useCoupleStore.setState({ couple: null, couples: [] }));
  await waitFor(async () => expect(await readBootSnapshot()).toBeNull());
});

it('깨진 값은 없는 것으로 본다', async () => {
  await sessionStorage.setItem('uriharu-boot-v1', '{');
  expect(await readBootSnapshot()).toBeNull();
});
