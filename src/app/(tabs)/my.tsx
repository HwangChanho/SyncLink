/**
 * 마이 탭(2.0 · 커플 전용 · 시안 mock-my.png ①).
 *
 *   - 로그인 안 함(둘러보기) → 로그인 안내(GuestGate) — 계정 화면이라 예시를 보여 줄 것이 없다
 *   - 로그인했는데 커플을 못 읽음(오프라인 등) → «다시 시도» 한 장
 *   - 커플 있음 → 두 사람 · 사귄 날 · Pro · 설정 줄
 *
 * 1.x 마이(사진 올리기·이름 자동 저장·다크 모드·분류·노트·운동 통계·외부 캘린더)는 12-21 에
 * 이 파일에서 빠졌다(LEAD «옛 디자인 싹 다 변경» · «밝은 종이 하나로» · «빼는 기능») — git 기록에 있다.
 */
import { useTranslation } from 'react-i18next';
import { GuestGate } from '@/components/common/GuestGate';
import { CoupleRetry } from '@/components/couple/CoupleRetry';
import { CoupleMy } from '@/components/couple/my/CoupleMy';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';

export default function MyScreen() {
  const { t } = useTranslation();
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const couple = useCoupleStore((s) => s.couple);
  if (!isAuthenticated) {
    return <GuestGate description={t('auth.guest.gate_my')} icon="person-outline" testID="guest-gate-my" />;
  }
  if (!couple) return <CoupleRetry />;
  return <CoupleMy couple={couple} />;
}
