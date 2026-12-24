/**
 * 캘린더 탭(2.0 · 커플 전용 · LEAD 12-21 «달 한 장 + 자연어 입력»).
 *
 *   - 로그인 안 함(둘러보기) → 예시 둘의 캘린더(누르면 로그인 안내)
 *   - 로그인했는데 커플을 못 읽음(오프라인 등) → «다시 시도» 한 장
 *   - 커플 있음 → 둘의 캘린더(달력 한 장 · 고른 날 카드 · 자연어 입력창)
 *
 * 1.x 캘린더(월·주·일 보기, 끌어 옮기기, 분류 필터, 휠 날짜 고르기, 검색 버튼)는 12-21 에 이 파일에서 빠졌다 — git 기록에 있다.
 */
import { CoupleCalendar } from '@/components/couple/calendar/CoupleCalendar';
import { CoupleRetry } from '@/components/couple/CoupleRetry';
import { CalendarDemo } from '@/components/couple/demo/CalendarDemo';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';

export default function CalendarScreen() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const couple = useCoupleStore((s) => s.couple);
  if (!isAuthenticated) return <CalendarDemo />;
  if (!couple) return <CoupleRetry />;
  return <CoupleCalendar key={couple.spaceId} couple={couple} />;
}
