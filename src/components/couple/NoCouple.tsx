/**
 * NoCouple — 상대가 있어야 하는 화면(기념일·지난 답)이 «지금 상대»를 아직 모를 때 대신 보인다.
 * 꺼진 앱을 알림으로 열거나 웹에서 새로고침하면 화면이 연결보다 먼저 뜬다 → 읽는 동안 기다리고,
 * 읽었는데도 상대가 없거나 로그인하지 않았을 때만 홈으로 보낸다. 못 읽었으면 다시 시도.
 */
import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { GoHome } from '@/components/common/GoHome';
import { CoupleRetry } from '@/components/couple/CoupleRetry';
import { CRAYON } from '@/constants/coupleTheme';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';

export function NoCouple() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const authLoading = useAuthStore((s) => s.isLoading);
  const state = useCoupleStore((s) => s.state);
  const refresh = useCoupleStore((s) => s.refresh);
  // 탭을 거치지 않고 바로 열린 화면이면 읽기를 여기서 시작한다
  useEffect(() => { if (isAuthenticated && state === 'idle') void refresh(); }, [isAuthenticated, state, refresh]);

  if (!authLoading && !isAuthenticated) return <GoHome />;
  if (state === 'error') return <CoupleRetry />;
  if (state === 'ready') return <GoHome />;
  return <View style={styles.wait}><ActivityIndicator color={CRAYON.coral} /></View>;
}

const styles = StyleSheet.create({
  wait: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: CRAYON.paper },
});
