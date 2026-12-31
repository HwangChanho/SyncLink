/**
 * GuideGate — 그림 안내를 «언제» 덮을지 정한다.
 *   - 처음: 이 기기에서 안내를 본 적이 없고, 로그인하지 않았고, 받은 초대가 없고, 탭 화면에 있을 때.
 *     (초대로 온 사람은 연결이 먼저다 · 로그인 화면이나 /admin 주소로 바로 들어온 사람은 막지 않는다)
 *   - 다시: 내 정보 «사용법 보기».
 * 로그인한 사람은 이미 쓰는 사람이므로 «봤음»으로 적어 둔다 — 나중에 로그아웃해도 안내가 뜨지 않게.
 */
import { useEffect } from 'react';
import { useSegments } from 'expo-router';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';
import { useOnboardingStore } from '@/stores/onboardingStore';
import { FirstGuide } from './FirstGuide';

export function GuideGate() {
  const segments = useSegments() as readonly string[];
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isLoading = useAuthStore((s) => s.isLoading);
  // undefined = 초대를 아직 찾는 중 → 기다린다
  const noInvite = useCoupleStore((s) => s.pendingInvite === null);
  const done = useOnboardingStore((s) => s.done);
  const replay = useOnboardingStore((s) => s.replay);

  useEffect(() => {
    if (isAuthenticated && done === false) void useOnboardingStore.getState().complete();
  }, [isAuthenticated, done]);

  const onTabs = segments.length === 0 || segments[0] === '(tabs)';
  const first = done === false && !isLoading && !isAuthenticated && noInvite && onTabs;
  return replay || first ? <FirstGuide replay={replay} /> : null;
}
