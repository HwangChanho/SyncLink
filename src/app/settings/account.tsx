/**
 * 계정 화면 — 로그아웃 · 회원 탈퇴(스토어 필수).
 * 탈퇴는 확인을 두 번 받는다(되돌릴 수 없음).
 *
 * 확인은 아래에서 올라오는 크레용 시트 하나로 묻는다(12-22 LEAD «로그아웃 창 고쳐»).
 * 예전에는 웹에서 브라우저 기본 확인 창(window.confirm)이 떠서 일정 삭제 확인과 모양이 달랐다.
 *
 * Route: /settings/account
 */
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { Seat } from '@/components/couple/CoupleArt';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonRow } from '@/components/couple/CrayonRow';
import { CrayonScreen } from '@/components/couple/CrayonScreen';
import { CrayonSheet } from '@/components/couple/CrayonSheet';
import { CRAYON, CRAYON_DISPLAY_FONT, SETTINGS_CARD } from '@/constants/coupleTheme';
import * as authService from '@/services/authService';
import { useAuthStore } from '@/stores/authStore';
import { logError } from '@/lib/errorLogger';

/**
 * 지금 열려 있는 확인 시트.
 *   - logout       : «로그아웃할까요?»
 *   - delete       : 탈퇴 첫 번째 확인(무엇이 지워지는지)
 *   - delete-final : 탈퇴 두 번째 확인(되돌릴 수 없음) — 의도하지 않은 누름을 한 번 더 막는다
 */
type Ask = 'logout' | 'delete' | 'delete-final';

export default function AccountScreen() {
  const { t } = useTranslation();
  const { user, setUser } = useAuthStore();

  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [ask, setAsk] = useState<Ask | null>(null);
  /** 실패했을 때 카드 아래에 보이는 한 줄(브라우저 알림 창 대신) */
  const [notice, setNotice] = useState<string | null>(null);

  // ─── Logout ──────────────────────────────────────────────────────────────

  /** 시트에서 «로그아웃»을 눌렀을 때 — 이 기기에서만 로그아웃한다(authService.signOut). */
  const logout = useCallback(async () => {
    setAsk(null);
    setNotice(null);
    setIsLoggingOut(true);
    try {
      await authService.signOut();
      setUser(null);
      // setUser(null) → useAuthGuard 가 /auth/login 으로 단일 redirect.
      // 여기서 router.replace 를 또 호출하면 가드 redirect 와 겹쳐 로그인
      // 화면이 두 번 떴다 → 명시적 replace 제거(2026-06-06 수정).
    } catch {
      setNotice(t('auth.logout.failed'));
      setIsLoggingOut(false);
    }
  }, [setUser, t]);

  // ─── Account deletion ───────────────────────────────────────────────────

  /** 두 번째 확인에서 «삭제»를 눌렀을 때 — 계정을 지운다. */
  const deleteAccount = useCallback(async () => {
    setAsk(null);
    setNotice(null);
    setIsDeleting(true);
    try {
      await authService.deleteAccount();
      setUser(null);
      // 로그아웃과 동일 — 가드가 단일 redirect. 중복 replace 제거.
    } catch (err) {
      void logError({ context: 'settings.account.delete', error: err });
      setNotice(t('auth.delete_account.failed'));
      setIsDeleting(false);
    }
  }, [setUser, t]);

  if (!user) return null;

  const busy = isLoggingOut || isDeleting;
  const close = () => setAsk(null);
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
          onPress={() => setAsk('logout')}
          disabled={busy}
          testID="settings-account-logout"
        />
        <CrayonRow
          label={t('auth.delete_account.button')}
          right={isDeleting ? <ActivityIndicator size="small" color={CRAYON.danger} /> : null}
          onPress={() => setAsk('delete')}
          disabled={busy}
          danger
          last
          testID="settings-account-delete"
        />
      </CrayonBox>
      {notice && <Text style={styles.notice} testID="settings-account-notice">{notice}</Text>}

      {/* 확인 시트 하나를 단계마다 다른 글로 채운다 — 일정 삭제 확인(EventForm)과 같은 모양 */}
      <CrayonSheet visible={ask !== null} onClose={close} testID="settings-account-sheet">
        {ask === 'logout' && (
          <>
            <Text style={styles.ask}>{t('auth.logout.confirm')}</Text>
            <CrayonButton label={t('auth.logout.button')} onPress={() => { void logout(); }} testID="settings-account-logout-confirm" />
          </>
        )}
        {ask === 'delete' && (
          <>
            <Text style={styles.ask}>{t('auth.delete_account.button')}</Text>
            <Text style={styles.body}>{t('auth.delete_account.confirm')}</Text>
            <CrayonButton
              label={t('auth.delete_account.button')}
              variant="danger"
              onPress={() => setAsk('delete-final')}
              testID="settings-account-delete-next"
            />
          </>
        )}
        {ask === 'delete-final' && (
          <>
            <Text style={styles.ask}>{t('common.confirm')}</Text>
            <Text style={styles.body}>{t('common.irreversible')}</Text>
            <CrayonButton
              label={t('common.delete')}
              variant="danger"
              onPress={() => { void deleteAccount(); }}
              testID="settings-account-delete-confirm"
            />
          </>
        )}
        <Pressable onPress={close} style={styles.cancel} accessibilityRole="button" testID="settings-account-cancel">
          <Text style={styles.cancelText}>{t('common.cancel')}</Text>
        </Pressable>
      </CrayonSheet>
    </CrayonScreen>
  );
}

const styles = StyleSheet.create({
  me: { alignItems: 'center', gap: 8, paddingBottom: 6 },
  email: { fontSize: 13, color: CRAYON.inkSub },
  notice: { fontSize: 13, color: CRAYON.danger, textAlign: 'center' },
  // 시트 제목 — 일정 삭제 확인(EventForm styles.ask)과 같은 글꼴·크기
  ask: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 24, color: CRAYON.ink, textAlign: 'center' },
  body: { fontSize: 14, lineHeight: 21, color: CRAYON.inkSub, textAlign: 'center' },
  // «취소» — 일정 삭제 시트(EventForm styles.link)와 같은 높이 44(누르기 쉬운 최소 크기)
  cancel: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  cancelText: { fontSize: 15, color: CRAYON.inkSub },
});
