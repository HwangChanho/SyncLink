/**
 * 계정 화면 — 로그아웃 · 회원 탈퇴(스토어 필수).
 * 탈퇴는 확인을 두 번 받는다(되돌릴 수 없음).
 *
 * Route: /settings/account
 */
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { Seat } from '@/components/couple/CoupleArt';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonRow } from '@/components/couple/CrayonRow';
import { CrayonScreen } from '@/components/couple/CrayonScreen';
import { CRAYON, SETTINGS_CARD } from '@/constants/coupleTheme';
import * as authService from '@/services/authService';
import { useAuthStore } from '@/stores/authStore';
import { showAlert } from '@/lib/webAlert';
import { logError } from '@/lib/errorLogger';

export default function AccountScreen() {
  const { t } = useTranslation();
  const { user, setUser } = useAuthStore();

  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // ─── Logout ──────────────────────────────────────────────────────────────

  const handleLogout = useCallback(() => {
    showAlert(
      t('auth.logout.button'),
      t('auth.logout.confirm'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('auth.logout.button'),
          style: 'destructive',
          onPress: async () => {
            setIsLoggingOut(true);
            try {
              await authService.signOut();
              setUser(null);
              // setUser(null) → useAuthGuard 가 /auth/login 으로 단일 redirect.
              // 여기서 router.replace 를 또 호출하면 가드 redirect 와 겹쳐 로그인
              // 화면이 두 번 떴다 → 명시적 replace 제거(2026-06-06 수정).
            } catch (err) {
              showAlert(
                t('common.error'),
                err instanceof Error ? err.message : t('auth.logout.failed'),
              );
              setIsLoggingOut(false);
            }
          },
        },
      ],
    );
  }, [setUser, t]);

  // ─── Account deletion ───────────────────────────────────────────────────

  const handleDeleteAccount = useCallback(() => {
    showAlert(
      t('auth.delete_account.button'),
      t('auth.delete_account.confirm'),
      [
        { text: t('common.cancel'), style: 'cancel' },
        {
          text: t('auth.delete_account.button'),
          style: 'destructive',
          onPress: () => {
            // Second confirmation — 의도하지 않은 탭 방지.
            showAlert(
              t('common.confirm'),
              t('common.irreversible'),
              [
                { text: t('common.cancel'), style: 'cancel' },
                {
                  text: t('common.delete'),
                  style: 'destructive',
                  onPress: async () => {
                    setIsDeleting(true);
                    try {
                      await authService.deleteAccount();
                      setUser(null);
                      // 로그아웃과 동일 — 가드가 단일 redirect. 중복 replace 제거.
                    } catch (err) {
                      void logError({ context: 'settings.account.delete', error: err });
                      showAlert(
                        t('common.error'),
                        err instanceof Error ? err.message : t('auth.delete_account.failed'),
                      );
                      setIsDeleting(false);
                    }
                  },
                },
              ],
            );
          },
        },
      ],
    );
  }, [setUser, t]);

  if (!user) return null;

  const busy = isLoggingOut || isDeleting;
  return (
    <CrayonScreen title={t('couple.my_account')}>
      {/* 지금 로그인한 계정 — 여러 계정을 쓰는 사람이 확인하는 자리 */}
      <View style={styles.me}>
        <Seat label={user.nickname || t('couple.me')} size={80} />
        {!!user.email && <Text style={styles.email}>{user.email}</Text>}
      </View>
      <CrayonBox seed={73} style={SETTINGS_CARD}>
        <CrayonRow
          label={t('auth.logout.button')}
          right={isLoggingOut ? <ActivityIndicator size="small" color={CRAYON.coral} /> : null}
          onPress={handleLogout}
          disabled={busy}
          testID="settings-account-logout"
        />
        <CrayonRow
          label={t('auth.delete_account.button')}
          right={isDeleting ? <ActivityIndicator size="small" color={CRAYON.danger} /> : null}
          onPress={handleDeleteAccount}
          disabled={busy}
          danger
          last
          testID="settings-account-delete"
        />
      </CrayonBox>
    </CrayonScreen>
  );
}

const styles = StyleSheet.create({
  me: { alignItems: 'center', gap: 8, paddingBottom: 6 },
  email: { fontSize: 13, color: CRAYON.inkSub },
});
