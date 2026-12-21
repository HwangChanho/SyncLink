/**
 * AppSplash — full-screen placeholder shown while RootLayout is still
 * resolving auth + onboarding state.
 *
 * Why we need this:
 *   On web, Expo Router renders the default route (typically `/(tabs)`)
 *   on first paint. By the time useAuthGuard's effect runs and dispatches
 *   `router.replace('/auth/login')`, the user has already seen one frame
 *   of the Home tab. The splash sits in front of the Stack until routing
 *   is committed to the correct screen, killing that flash.
 *
 * 모양: 종이 바탕 가운데 하트로 봉한 편지(12-21 — 옛 회색 뼈대 막대를 대신한다). 이미지·네트워크 없음.
 */

import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { LoveLetter } from '@/components/couple/CoupleArt';
import { CRAYON } from '@/constants/coupleTheme';

/**
 * @param children - 그림 아래에 덧붙일 내용(2026-11-27: 서버 연결 안내 카드). 없으면 그림만.
 */
export function AppSplash({ children }: { children?: ReactNode }) {
  return (
    <View style={styles.container}>
      <LoveLetter width={112} />
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  // 화면 전체를 덮는다 — 뒤의 스택이 한 프레임이라도 보이지 않게(zIndex·elevation 둘 다)
  container: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 24,
    paddingHorizontal: 20,
    backgroundColor: CRAYON.paper,
    zIndex: 100,
    elevation: 10,
  },
});
