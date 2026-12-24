/**
 * 홈 탭(2.0 · 커플 전용).
 *
 *   - 로그인 안 함(둘러보기) → 예시 둘의 홈(LEAD 12-21 «예시 커플 화면» — 누르면 로그인 안내)
 *   - 로그인했는데 커플을 못 읽음(오프라인 등 — 이동 규칙이 막지 않는다) → «다시 시도» 한 장
 *   - 커플 있음(혼자 기다림 포함) → 둘의 홈
 * 커플이 없는 로그인 사용자는 이동 규칙(useCoupleGate)이 시작 화면으로 보내 여기 오지 않는다.
 *
 * 1.x 의 옛 홈(오늘·다음·오늘의 제안·자연어 입력창)은 12-21 에 이 파일에서 빠졌다 — git 기록에 있다.
 * 자연어 입력창은 캘린더 탭에 그대로 있다.
 */
import { CoupleRetry } from '@/components/couple/CoupleRetry';
import { CoupleHomeDemo } from '@/components/couple/demo/CoupleHomeDemo';
import { CoupleHome } from '@/components/couple/home/CoupleHome';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';

export default function HomeScreen() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const couple = useCoupleStore((s) => s.couple);
  if (!isAuthenticated) return <CoupleHomeDemo />;
  if (!couple) return <CoupleRetry />;
  return <CoupleHome key={couple.spaceId} couple={couple} />;
}
