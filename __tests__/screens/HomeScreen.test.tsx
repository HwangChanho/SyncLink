/**
 * __tests__/screens/HomeScreen.test.tsx — 홈 탭 입구의 세 갈래(2.0 · 12-21).
 *
 *   로그인 안 함 → 예시 둘의 홈 · 로그인 + 커플 못 읽음 → «다시 시도» · 로그인 + 커플 있음 → 둘의 홈
 * 각 화면 내용은 실기(웹)·lib 시험이 맡고, 여기서는 «어느 화면으로 가는가»만 잠근다.
 * 1.x 옛 홈(오늘 일정·할 일 목록) 시험은 옛 홈이 빠지며 함께 빠졌다(TASK-412 — git 기록).
 */
import { render, screen } from '@testing-library/react-native';
import HomeScreen from '@/app/(tabs)/index';
import type { CoupleSummary } from '@/services/coupleService';

// ─── 세 화면은 이름만 그리는 대역으로 바꾼다(각자의 데이터 읽기를 끊는다) ─────────────
jest.mock('@/components/couple/demo/CoupleHomeDemo', () => {
  const { Text: T } = jest.requireActual('react-native');
  return { CoupleHomeDemo: () => <T>예시 홈</T> };
});
jest.mock('@/components/couple/CoupleRetry', () => {
  const { Text: T } = jest.requireActual('react-native');
  return { CoupleRetry: () => <T>다시 시도</T> };
});
jest.mock('@/components/couple/home/CoupleHome', () => {
  const { Text: T } = jest.requireActual('react-native');
  return { CoupleHome: ({ couple }: { couple: CoupleSummary }) => <T>{`둘의 홈 ${couple.spaceId}`}</T> };
});

// ─── store: selector 를 시험마다 정한 상태에 적용한다(jest 규칙상 mock 안 변수는 mock 으로 시작) ───
let mockAuthState = { isAuthenticated: false };
let mockCoupleState: { couple: CoupleSummary | null } = { couple: null };
jest.mock('@/stores/authStore', () => ({
  useAuthStore: (sel: (s: typeof mockAuthState) => unknown) => sel(mockAuthState),
}));
jest.mock('@/stores/coupleStore', () => ({
  useCoupleStore: (sel: (s: typeof mockCoupleState) => unknown) => sel(mockCoupleState),
}));

const COUPLE: CoupleSummary = { spaceId: 'space-1', inviteCode: 'ABC123', startedOn: '2026-02-11', partner: null };

describe('홈 탭 입구', () => {
  it('로그인 안 함 → 예시 둘의 홈', () => {
    mockAuthState = { isAuthenticated: false };
    mockCoupleState = { couple: null };
    render(<HomeScreen />);
    expect(screen.getByText('예시 홈')).toBeTruthy();
  });

  it('로그인했지만 커플을 못 읽음 → 다시 시도', () => {
    mockAuthState = { isAuthenticated: true };
    mockCoupleState = { couple: null };
    render(<HomeScreen />);
    expect(screen.getByText('다시 시도')).toBeTruthy();
  });

  it('커플 있음 → 둘의 홈(그 커플로)', () => {
    mockAuthState = { isAuthenticated: true };
    mockCoupleState = { couple: COUPLE };
    render(<HomeScreen />);
    expect(screen.getByText('둘의 홈 space-1')).toBeTruthy();
  });

  it('로그아웃 직후 남은 커플 값이 있어도 로그인 안 함이면 예시', () => {
    mockAuthState = { isAuthenticated: false };
    mockCoupleState = { couple: COUPLE };
    render(<HomeScreen />);
    expect(screen.getByText('예시 홈')).toBeTruthy();
  });
});
