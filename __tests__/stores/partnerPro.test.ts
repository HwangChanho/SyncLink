/**
 * «한 명이 결제하면 둘 다 Pro»(2.0) — 앱 쪽 요금제 셈.
 *
 * 지키는 것:
 *   1. 내 구독과 상대 구독 중 하나라도 Pro 면 plan = 'pro'
 *   2. 내 구독이 풀려도(setPlan('free')) 상대가 Pro 면 Pro 유지 · 상대까지 풀리면 free
 *   3. 서버를 못 읽으면 옛 값 유지(오프라인에서 Pro 가 풀리지 않는다)
 *   4. 옛 저장본(ownPlan 없음)은 plan 을 내 구독으로 읽는다
 *   5. 커플이 확정될 때 상대 Pro 를 묻고, 커플이 없으면 끈다
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSubscriptionStore } from '@/stores/subscriptionStore';
import { useCoupleStore } from '@/stores/coupleStore';
import { getPartnerIsPro } from '@/services/couplePlanService';
import type { CoupleSummary } from '@/services/coupleService';

jest.mock('@/services/couplePlanService', () => ({ getPartnerIsPro: jest.fn() }));
jest.mock('@/services/coupleService', () => ({ getMyCouple: jest.fn() }));

const askPartner = getPartnerIsPro as jest.Mock;
const state = () => useSubscriptionStore.getState();
/** 비동기 후속 처리(refreshPartnerPro)가 끝날 때까지 한 박자 */
const flush = () => new Promise((resolve) => setImmediate(resolve));

const COUPLE: CoupleSummary = {
  spaceId: 's1', inviteCode: 'c', startedOn: null, partner: { id: 'p', nickname: '도윤', avatarUrl: null },
};

beforeEach(async () => {
  await AsyncStorage.clear();
  askPartner.mockReset();
  useSubscriptionStore.setState({ plan: 'free', ownPlan: 'free', partnerPro: false });
  useCoupleStore.setState({ couple: null, state: 'idle' });
});

describe('요금제 셈', () => {
  it('상대만 Pro 여도 plan 은 pro, 내 구독은 free 로 남는다', () => {
    state().setPartnerPro(true);
    expect(state().plan).toBe('pro');
    expect(state().ownPlan).toBe('free');
    expect(state().canUseAI()).toEqual({ allowed: true, reason: 'ok' });
  });

  it('내 구독이 풀려도 상대가 Pro 면 유지, 상대까지 풀리면 free', () => {
    state().setPlan('pro');
    state().setPartnerPro(true);
    state().setPlan('free');
    expect(state().plan).toBe('pro');
    state().setPartnerPro(false);
    expect(state().plan).toBe('free');
  });
});

describe('서버에서 다시 읽기', () => {
  it('성공하면 받은 값으로 바꾼다', async () => {
    askPartner.mockResolvedValue(true);
    await state().refreshPartnerPro();
    expect(state().partnerPro).toBe(true);
  });

  it('실패하면 옛 값을 유지한다', async () => {
    state().setPartnerPro(true);
    askPartner.mockRejectedValue(new Error('offline'));
    await state().refreshPartnerPro();
    expect(state().plan).toBe('pro');
  });
});

describe('저장본 복원', () => {
  it('ownPlan 이 없는 옛 저장본은 plan 을 내 구독으로 읽는다', async () => {
    await AsyncStorage.setItem('synclink:subscription', JSON.stringify({ plan: 'pro' }));
    await state().hydrate();
    expect(state()).toMatchObject({ ownPlan: 'pro', partnerPro: false, plan: 'pro' });
  });

  it('상대 덕분에 Pro 였던 저장본은 그대로 돌아온다', async () => {
    await AsyncStorage.setItem('synclink:subscription', JSON.stringify({ plan: 'pro', ownPlan: 'free', partnerPro: true }));
    await state().hydrate();
    expect(state()).toMatchObject({ ownPlan: 'free', partnerPro: true, plan: 'pro' });
  });
});

describe('커플이 바뀔 때', () => {
  it('상대가 있으면 서버에 묻는다', async () => {
    askPartner.mockResolvedValue(true);
    useCoupleStore.getState().setCouple(COUPLE);
    await flush();
    expect(state().plan).toBe('pro');
  });

  it('혼자 기다리거나 커플이 없으면 묻지 않고 끈다', () => {
    state().setPartnerPro(true);
    useCoupleStore.getState().setCouple({ ...COUPLE, partner: null });
    expect(askPartner).not.toHaveBeenCalled();
    expect(state().plan).toBe('free');
  });
});
