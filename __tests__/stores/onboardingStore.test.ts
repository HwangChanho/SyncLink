/** 그림 안내 기록 — 처음 본 것과 다시 연 것을 가른다 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ONBOARDING_STORAGE_KEY, useOnboardingStore } from '@/stores/onboardingStore';

describe('onboardingStore', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
    useOnboardingStore.setState({ done: false, replay: false });
  });

  it('처음 본 안내를 닫으면 «봤음»으로 남는다', async () => {
    useOnboardingStore.getState().close();
    expect(useOnboardingStore.getState().done).toBe(true);
    await Promise.resolve();
    expect(await AsyncStorage.getItem(ONBOARDING_STORAGE_KEY)).toBe('true');
  });

  it('다시 연 안내는 닫히기만 한다', () => {
    useOnboardingStore.setState({ done: true });
    useOnboardingStore.getState().open();
    expect(useOnboardingStore.getState().replay).toBe(true);
    useOnboardingStore.getState().close();
    expect(useOnboardingStore.getState()).toMatchObject({ replay: false, done: true });
  });
});
