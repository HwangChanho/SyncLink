/**
 * 연결하기 전 «상대에게 보일 이름» 묻기.
 *
 * 지키는 것:
 *   1. 이메일 앞부분·빈 이름·서버 기본값만 묻는다(직접 정한 이름은 묻지 않는다)
 *   2. 정하면 true, 그냥 닫으면 false — 부르기·수락이 이 값으로 이어가거나 멈춘다
 *   3. 저장에 실패하면 내 정보를 바꾸지 않는다
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { isAutoName } from '@/lib/myName';
import { needsMyName, saveMyName, SHEET_CLOSE_MS, useMyNameStore } from '@/stores/myNameStore';
import { useAuthStore } from '@/stores/authStore';
import { updateProfile } from '@/services/authService';

jest.mock('@/services/authService', () => ({ updateProfile: jest.fn() }));
jest.mock('@/lib/errorLogger', () => ({ logError: jest.fn() }));

const update = updateProfile as jest.Mock;
const signIn = (nickname: string) => useAuthStore.setState({ user: { id: 'u', email: 'Minji.k@example.com', nickname } as never });

/** 저장소를 읽고 시트가 뜰 때까지 */
const opened = async () => { for (let i = 0; i < 10; i++) await Promise.resolve(); };

beforeEach(async () => { await AsyncStorage.clear(); jest.useFakeTimers(); update.mockReset(); useMyNameStore.setState({ waiting: null }); });
afterEach(() => { jest.useRealTimers(); useAuthStore.setState({ user: null }); });

test('이메일 앞부분·빈 이름·기본값만 «직접 정하지 않은 이름»이다', () => {
  expect(isAutoName('minji.k', 'Minji.k@example.com')).toBe(true);
  expect(isAutoName('  ', 'a@b.c')).toBe(true);
  expect(isAutoName(null, null)).toBe(true);
  expect(isAutoName('User', 'a@b.c')).toBe(true);
  expect(isAutoName('민지', 'minji@example.com')).toBe(false);
  expect(isAutoName('민지', null)).toBe(false);
});

test('이름이 있으면 묻지 않고 지나간다', async () => {
  signIn('민지');
  await expect(useMyNameStore.getState().ensure()).resolves.toBe(true);
  expect(useMyNameStore.getState().waiting).toBeNull();
});

test('로그인 전이면 묻지 않는다', async () => {
  await expect(needsMyName()).resolves.toBe(false);
});

test('정하면 시트가 다 내려간 뒤 true', async () => {
  signIn('minji.k');
  const answer = useMyNameStore.getState().ensure();
  await opened();
  expect(useMyNameStore.getState().waiting).not.toBeNull();
  const done = jest.fn();
  void answer.then(done);
  useMyNameStore.getState().finish(true);
  expect(useMyNameStore.getState().waiting).toBeNull();
  await Promise.resolve();
  expect(done).not.toHaveBeenCalled();
  jest.advanceTimersByTime(SHEET_CLOSE_MS);
  await expect(answer).resolves.toBe(true);
});

test('그냥 닫거나 두 번 부르면 앞의 것은 false', async () => {
  signIn('minji.k');
  const first = useMyNameStore.getState().ensure();
  await opened();
  const second = useMyNameStore.getState().ensure();
  await opened();
  await expect(first).resolves.toBe(false);
  useMyNameStore.getState().finish(false);
  await expect(second).resolves.toBe(false);
});

test('저장 — 성공하면 내 정보가 바뀌고, 실패하면 그대로', async () => {
  signIn('minji.k');
  update.mockRejectedValueOnce(new Error('offline'));
  await expect(saveMyName('민지')).resolves.toBe(false);
  await expect(needsMyName()).resolves.toBe(true);
  update.mockResolvedValueOnce({ id: 'u', email: 'Minji.k@example.com', nickname: '민지' });
  await expect(saveMyName('민지')).resolves.toBe(true);
  await expect(needsMyName()).resolves.toBe(false);
});

test('이메일 앞부분과 같은 이름을 직접 정하면 다시 묻지 않는다 — 다른 회원에게는 묻는다', async () => {
  signIn('minji.k');
  update.mockResolvedValueOnce({ id: 'u', email: 'Minji.k@example.com', nickname: 'minji.k' });
  await saveMyName('minji.k');
  await expect(needsMyName()).resolves.toBe(false);
  useAuthStore.setState({ user: { id: 'v', email: 'doyun@example.com', nickname: 'doyun' } as never });
  await expect(needsMyName()).resolves.toBe(true);
});
