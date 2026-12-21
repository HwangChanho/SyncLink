/**
 * LoginPromptSheet — soft sign-in bottom sheet for browsing guests.
 *
 * Mounted once at the root layout; visibility is driven by loginPromptStore.
 * A guest who attempts a value action (create event, AI input, share) sees
 * this instead of being bounced to the login screen, then can sign in or
 * dismiss and keep browsing. Part A / Phase 2 of the 2026-06-04 guest plan.
 * 그림 · 한 줄 · 로그인 · 나중에.
 */

import { Pressable, StyleSheet, View } from 'react-native';
import { router, useSegments } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { LoveLetter } from '@/components/couple/CoupleArt';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonSheet } from '@/components/couple/CrayonSheet';
import { CRAYON } from '@/constants/coupleTheme';
import { useLoginPromptStore } from '@/stores/loginPromptStore';

export function LoginPromptSheet() {
  const { t } = useTranslation();

  const visible = useLoginPromptStore((s) => s.visible);
  const message = useLoginPromptStore((s) => s.message);
  const close = useLoginPromptStore((s) => s.close);

  // 로그인/온보딩 화면에서는 절대 띄우지 않는다. 시트(RN Modal)가 로그인 화면에
  // 남아 있으면 로그인 직후 라우팅 전환과 겹쳐 iOS 터치 deadlock → 검은 화면.
  const seg0 = (useSegments() as readonly string[])[0];
  const onAuthFlow = seg0 === 'auth' || seg0 === 'onboarding';

  // Close first so the sheet's exit animation doesn't fight the navigation
  // transition to the login screen.
  const handleLogin = () => {
    close();
    router.push('/auth/login');
  };

  return (
    <CrayonSheet visible={visible && !onAuthFlow} onClose={close} testID="login-prompt">
      <View style={styles.art}><LoveLetter width={104} /></View>
      <Text style={styles.title}>{message ?? t('auth.guest.sheet_title')}</Text>
      <CrayonButton label={t('auth.guest.sheet_cta')} onPress={handleLogin} testID="login-prompt-go" />
      <Pressable onPress={close} style={styles.later} accessibilityRole="button">
        <Text style={styles.laterText}>{t('auth.guest.sheet_later')}</Text>
      </Pressable>
    </CrayonSheet>
  );
}

const styles = StyleSheet.create({
  art: { alignItems: 'center', paddingTop: 6 },
  title: { fontSize: 17, lineHeight: 24, fontWeight: '700', color: CRAYON.ink, textAlign: 'center' },
  later: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  laterText: { fontSize: 15, color: CRAYON.inkSub },
});
