/**
 * Pro 결제 화면(2.0) — 돈이 걸린 흐름.
 *
 * 지키는 것:
 *   1. 스토어에서 받은 월간 가격만 보인다(못 받으면 다시 시도, 결제 버튼 없음)
 *   2. 결제 성공 → 내 구독 pro → 화면이 «둘 다 Pro» 로 바뀌고 결제 버튼이 사라진다
 *   3. 스스로 닫은 결제는 조용히 · 진짜 실패는 알린다(메시지에 0 이 있어도 — 옛 화면은 취소로 삼켰다)
 *   4. 결제는 끝났는데 권한이 안 켜졌으면 «복원» 안내
 *   5. 상대 덕분에 Pro 면 가격·결제 버튼이 없다(두 번 결제 방지)
 *   6. 앱의 무료 사진 한도 = DB 트리거(087)의 한도
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import PaywallScreen from '@/app/subscription/paywall';
import { COUPLE_PHOTO_FREE_LIMIT, isPhotoLimitError } from '@/services/couplePhotoService';
import * as purchase from '@/services/purchaseService';
import { useAuthStore } from '@/stores/authStore';
import { useSubscriptionStore } from '@/stores/subscriptionStore';
import { useCoupleStore } from '@/stores/coupleStore';

jest.mock('@/services/couplePlanService', () => ({ getPartnerIsPro: jest.fn() }));
jest.mock('@/services/purchaseService', () => ({
  ...jest.requireActual('@/services/purchaseService'),
  getOfferings: jest.fn(),
  purchasePackage: jest.fn(),
  restorePurchases: jest.fn(),
  manageSubscriptions: jest.fn(),
  checkProStatus: jest.fn(),
}));

const mocked = purchase as jest.Mocked<typeof purchase>;
const MONTHLY = { identifier: '$rc_monthly', product: { priceString: '₩3,900' } };
/** 옛 RevenueCat 설정 — 연간 칸에 월간 상품이 잘못 붙어 있다 */
const WRONG_ANNUAL = { identifier: '$rc_annual', product: { priceString: '₩9,999' } };

/** 화면을 띄우고 가격이 보일 때까지 기다린다 */
async function open() {
  const view = render(<PaywallScreen />);
  await waitFor(() => expect(view.queryByText('₩3,900')).toBeTruthy());
  return view;
}

beforeEach(() => {
  jest.clearAllMocks();
  mocked.getOfferings.mockResolvedValue([WRONG_ANNUAL, MONTHLY] as never);
  mocked.checkProStatus.mockResolvedValue(true);
  useSubscriptionStore.setState({ plan: 'free', ownPlan: 'free', partnerPro: false });
  useCoupleStore.setState({
    couple: { spaceId: 's', inviteCode: 'c', startedOn: null, partner: { id: 'p', nickname: '도윤', avatarUrl: null } }, state: 'ready',
  });
});

it('월간 가격만 보인다(연간 칸은 쓰지 않는다)', async () => {
  const view = await open();
  expect(view.queryByText('₩9,999')).toBeNull();
});

it('가격을 못 받으면 결제 버튼 대신 다시 시도', async () => {
  mocked.getOfferings.mockRejectedValueOnce(new Error('offline'));
  const view = render(<PaywallScreen />);
  const retry = await waitFor(() => view.getByTestId('paywall-retry'));
  expect(view.queryByTestId('paywall-cta')).toBeNull();
  fireEvent.press(retry);
  await waitFor(() => expect(view.queryByText('₩3,900')).toBeTruthy());
});

it('결제에 성공하면 내 구독이 pro 가 되고 화면이 바뀐다', async () => {
  mocked.purchasePackage.mockResolvedValue(true);
  const view = await open();
  await act(async () => { fireEvent.press(view.getByTestId('paywall-cta')); });
  expect(mocked.purchasePackage).toHaveBeenCalledWith(MONTHLY);
  expect(useSubscriptionStore.getState().ownPlan).toBe('pro');
  expect(view.getByTestId('paywall-active')).toBeTruthy();
  expect(view.queryByTestId('paywall-cta')).toBeNull();
});

it('스스로 닫은 결제는 조용히 넘긴다', async () => {
  mocked.purchasePackage.mockRejectedValue(Object.assign(new Error('Purchase was cancelled.'), { userCancelled: true }));
  const view = await open();
  await act(async () => { fireEvent.press(view.getByTestId('paywall-cta')); });
  expect(view.queryByTestId('paywall-notice')).toBeNull();
  expect(useSubscriptionStore.getState().plan).toBe('free');
});

it('진짜 실패는 메시지에 0 이 있어도 알린다', async () => {
  mocked.purchasePackage.mockRejectedValue(Object.assign(new Error('Store error 500'), { userCancelled: false }));
  const view = await open();
  await act(async () => { fireEvent.press(view.getByTestId('paywall-cta')); });
  expect(view.getByTestId('paywall-notice')).toBeTruthy();
});

it('결제는 끝났는데 권한이 안 켜졌으면 안내하고 Free 로 둔다', async () => {
  mocked.purchasePackage.mockResolvedValue(false);
  const view = await open();
  await act(async () => { fireEvent.press(view.getByTestId('paywall-cta')); });
  expect(view.getByTestId('paywall-notice')).toBeTruthy();
  expect(useSubscriptionStore.getState().plan).toBe('free');
});

it('상대 덕분에 Pro 면 가격·결제 버튼이 없고 스토어에도 묻지 않는다', () => {
  useSubscriptionStore.setState({ plan: 'pro', ownPlan: 'free', partnerPro: true });
  const view = render(<PaywallScreen />);
  expect(view.getByTestId('paywall-active')).toBeTruthy();
  expect(view.queryByTestId('paywall-cta')).toBeNull();
  expect(view.queryByTestId('paywall-manage')).toBeNull();
  expect(mocked.getOfferings).not.toHaveBeenCalled();
});

it('내 구독 Pro — 스토어 구독이 있거나 물어보지 못했을 때만 «구독 관리»가 보인다', async () => {
  useSubscriptionStore.setState({ plan: 'pro', ownPlan: 'pro', partnerPro: false });
  // 결제 없이 서버에서 Pro 로 올린 계정 — 누르면 애플의 «구독 없음» 빈 창이 뜨던 것(LEAD 12-31)
  mocked.checkProStatus.mockResolvedValue(false);
  const granted = render(<PaywallScreen />);
  await act(async () => {});
  expect(granted.getByTestId('paywall-active')).toBeTruthy();
  expect(granted.queryByTestId('paywall-manage')).toBeNull();
  granted.unmount();

  mocked.checkProStatus.mockResolvedValue(true);
  const paid = render(<PaywallScreen />);
  await waitFor(() => expect(paid.getByTestId('paywall-manage')).toBeTruthy());
  paid.unmount();

  mocked.checkProStatus.mockRejectedValue(new Error('offline'));
  const unknown = render(<PaywallScreen />);
  await waitFor(() => expect(unknown.getByTestId('paywall-manage')).toBeTruthy());
});

it('무료 사진 한도는 DB 트리거와 같은 값이고, 그 오류를 알아본다', () => {
  const sql = readFileSync(join(__dirname, '../../supabase/migrations/087_couple_pro_share_photo_limit.sql'), 'utf8');
  expect(sql).toContain(`v_limit constant int := ${COUPLE_PHOTO_FREE_LIMIT};`);
  expect(sql).toContain("raise exception 'couple_photo_limit'");
  expect(isPhotoLimitError({ message: 'couple_photo_limit', code: 'P0001' })).toBe(true);
  expect(isPhotoLimitError(new Error('network'))).toBe(false);
});

it('탭을 거치지 않고 바로 열려도 로그인이 확인되면 상대를 읽어 온다', async () => {
  const before = useCoupleStore.getState().refresh;
  const refresh = jest.fn().mockResolvedValue(undefined);
  useCoupleStore.setState({ couple: null, couples: [], state: 'idle', refresh });
  useAuthStore.setState({ isAuthenticated: false });
  try {
    await open();
    expect(refresh).not.toHaveBeenCalled();
    await act(async () => { useAuthStore.setState({ isAuthenticated: true }); });
    expect(refresh).toHaveBeenCalledTimes(1);
  } finally {
    useCoupleStore.setState({ refresh: before });
    useAuthStore.setState({ isAuthenticated: false });
  }
});
