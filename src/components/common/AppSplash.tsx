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
 * 모양: OS 가 먼저 보여 주는 스플래시(app.json)와 같은 그림을 같은 자리·크기로 — 넘어올 때 그림이 바뀌어 보이지 않게.
 *  - iOS     : 세로 그림 전체를 화면에 맞춤(contain)
 *  - Android : 편지 마크 200dp(시스템 스플래시의 아이콘 자리)
 *  - 웹      : OS 스플래시가 없다 → 바로 그려지는 벡터 편지
 */

import type { ReactNode } from 'react';
import { Image, Platform, StyleSheet, View } from 'react-native';
import { LoveLetter } from '@/components/couple/CoupleArt';
import { CRAYON } from '@/constants/coupleTheme';

function SplashArt() {
  if (Platform.OS === 'ios') return <Image source={require('../../../images/SplashScreen.png')} style={styles.full} resizeMode="contain" fadeDuration={0} />;
  if (Platform.OS === 'android') return <Image source={require('../../../images/UriharuLogo_mono.png')} style={styles.mark} fadeDuration={0} />;
  return <LoveLetter width={112} />;
}

/**
 * @param children - 그림 아래에 덧붙일 내용(2026-11-27: 서버 연결 안내 카드). 없으면 그림만.
 */
export function AppSplash({ children }: { children?: ReactNode }) {
  return (
    <View style={styles.container}>
      <SplashArt />
      {/* 그림은 가운데 그대로 두고 그 아래에 — 안내가 뜰 때 그림이 밀리지 않는다 */}
      {children ? <View style={styles.below}>{children}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  // 화면 전체를 덮는다 — 뒤의 스택이 한 프레임이라도 보이지 않게(zIndex·elevation 둘 다)
  container: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: CRAYON.paper,
    zIndex: 100,
    elevation: 10,
  },
  // 그림 파일의 크기가 기본 폭·높이로 붙으므로 100% 를 적어 준다
  full: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  mark: { width: 200, height: 200 },
  below: { position: 'absolute', top: '66%', left: 20, right: 20, alignItems: 'center' },
});
