/**
 * 홈의 마음 고르기 — 저장된 값이 바로 보이고, 먼저 시작한 느린 읽기가 덮지 않는다.
 */
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { useCoupleHome } from '@/hooks/useCoupleHome';
import { getMoods, setMood } from '@/services/coupleMoodService';
import { useAuthStore } from '@/stores/authStore';

jest.mock('expo-router', () => ({ useFocusEffect: (run: () => void) => jest.requireActual('react').useEffect(run, [run]) }));
jest.mock('@/services/coupleMoodService', () => ({ getMoods: jest.fn(), setMood: jest.fn() }));
jest.mock('@/services/coupleAnniversaryService', () => ({ listCoupleAnniversaries: jest.fn().mockResolvedValue([]) }));
jest.mock('@/services/couplePhotoService', () => ({ listPhotos: jest.fn().mockResolvedValue([]) }));
jest.mock('@/services/coupleQuestionService', () => ({ getQuestionState: jest.fn().mockRejectedValue(new Error('x')), CoupleNudgeError: class extends Error {} }));

const partner = { userId: 'you', mood: 'rain' as const, at: new Date().toISOString() };

it('고른 마음이 바로 보이고, 늦게 온 옛 읽기가 덮지 않는다', async () => {
  useAuthStore.setState({ user: { id: 'me' } } as never);
  jest.mocked(setMood).mockResolvedValue(undefined);
  jest.mocked(getMoods).mockResolvedValueOnce([partner]);
  const { result } = renderHook(() => useCoupleHome('s1', null));
  await waitFor(() => expect(result.current.moods).toEqual([partner]));

  // 느린 읽기를 시작해 둔 채로 고른다
  let finish: (v: typeof partner[]) => void = () => undefined;
  jest.mocked(getMoods).mockReturnValueOnce(new Promise((ok) => { finish = ok; }));
  let slow: Promise<void> = Promise.resolve();
  act(() => { slow = result.current.reload(); });
  await act(() => result.current.pickMood('sun'));
  await act(async () => { finish([partner]); await slow; });
  expect(result.current.moods?.map((m) => m.mood)).toEqual(['rain', 'sun']);

  await act(() => result.current.pickMood(null));
  expect(result.current.moods).toEqual([partner]);
});

it('저장에 실패하면 던지고 보이던 값을 그대로 둔다', async () => {
  jest.mocked(getMoods).mockResolvedValue([partner]);
  jest.mocked(setMood).mockRejectedValueOnce(new Error('x'));
  const { result } = renderHook(() => useCoupleHome('s2', null));
  await waitFor(() => expect(result.current.moods).toEqual([partner]));
  await expect(result.current.pickMood('sun')).rejects.toThrow();
  expect(result.current.moods).toEqual([partner]);
});
