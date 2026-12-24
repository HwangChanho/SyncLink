/**
 * 알림 설정 — 상대가 일정을 넣거나 고치면 알림 · 기념일 알림(앱만, 이 휴대폰에만 저장 — 2.2).
 *
 * 저장: users.notification_preferences.space_activity (authService.updateNotificationPreferences)
 * 🔴 옛 화면의 «일정 리마인더»(event_reminder)·«공유 일정 알림»(event_share) 스위치는 뺐다(12-21) —
 *    그 값을 읽는 코드가 앱·서버 어디에도 없어 눌러도 아무 일이 없었다. 서버(dispatch-notifications)는
 *    space_activity 만 본다. 콕 찌르기는 이 스위치와 상관없이 온다.
 * 웹에서는 브라우저 알림을 켜는 버튼이 더 보인다(브라우저는 누름 없이 권한을 물을 수 없다).
 *
 * Route: /settings/notifications
 */

import { useState, useEffect, useCallback } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonRow } from '@/components/couple/CrayonRow';
import { CrayonScreen } from '@/components/couple/CrayonScreen';
import { CrayonSwitch } from '@/components/couple/CrayonSwitch';
import { APP_BRAND } from '@/constants/config';
import { CRAYON, SETTINGS_CARD } from '@/constants/coupleTheme';
import {
  requestWebPushPermission,
  getWebPushPermission,
  type WebPushRegistrationResult,
} from '@/hooks/useWebPush';
import { showAlert } from '@/lib/webAlert';
import {
  updateNotificationPreferences,
  DEFAULT_NOTIFICATION_PREFERENCES,
  type NotificationPreferences,
} from '@/services/authService';
import { milestoneRemindersOn, setMilestoneRemindersOn, syncMilestoneReminders } from '@/services/milestoneReminderService';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';

export default function NotificationsSettingsScreen() {
  const { t } = useTranslation();
  const { user, setUser } = useAuthStore();

  /** 서버에 저장된 값(없으면 기본 = 켬) */
  const saved = (user as (typeof user & { notification_preferences?: NotificationPreferences }) | null)
    ?.notification_preferences?.space_activity ?? DEFAULT_NOTIFICATION_PREFERENCES.space_activity;
  /** 저장하는 동안 먼저 보여 줄 값(null = 저장 중 아님) */
  const [pending, setPending] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);

  // ── Web push permission state ────────────────────────────────────────────
  // On web only: track whether the browser has granted notification access.
  // Drives the "알림 활성화" CTA visibility below the toggles.
  const [webPushPerm, setWebPushPerm] = useState<NotificationPermission | 'unsupported'>('unsupported');
  const [webPushBusy, setWebPushBusy] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') setWebPushPerm(getWebPushPermission());
  }, []);

  /**
   * Click-to-enable handler. Browsers reject Notification.requestPermission
   * unless invoked from a real user gesture, so this MUST run on press —
   * not on mount or in an effect.
   */
  const handleEnableWebPush = useCallback(async () => {
    setWebPushBusy(true);
    try {
      const result: WebPushRegistrationResult = await requestWebPushPermission();
      setWebPushPerm(getWebPushPermission());
      // showAlert maps to window.alert on web; native Alert.alert sometimes
      // doesn't render under React Native Web.
      if (result === 'granted') {
        showAlert('알림 활성화 완료', '이제 이 브라우저로 알림을 받습니다.');
      } else if (result === 'denied') {
        showAlert(
          '알림 권한 필요',
          '브라우저에서 이 사이트의 알림이 차단되어 있어 다시 요청할 수 없습니다.\n\n' +
          '• Chrome: 주소창 왼쪽 자물쇠/정보 아이콘 → 알림 → 허용\n' +
          `• Safari: 환경설정 → 웹사이트 → 알림 → ${APP_BRAND} → 허용\n` +
          '• Firefox: 주소창 왼쪽 방패 아이콘 → 사이트 권한 → 알림 → 허용',
        );
      } else if (result === 'no-user') {
        showAlert('로그인 필요', '먼저 로그인 후 다시 시도해 주세요.');
      } else if (result === 'not-configured') {
        showAlert('설정 누락', 'VAPID 공개키가 설정되지 않았습니다 (관리자 문의).');
      } else if (result === 'unsupported') {
        showAlert('미지원 브라우저', '이 브라우저는 웹 푸시를 지원하지 않습니다.');
      } else {
        showAlert('등록 실패', '알림 등록 중 오류가 발생했습니다. 브라우저 콘솔의 [webpush] 로그를 확인해 주세요.');
      }
    } finally {
      setWebPushBusy(false);
    }
  }, []);

  /** 스위치 — 먼저 바꿔 보이고 저장한다. 실패하면 되돌아가고 한 줄로 알린다 */
  const toggle = useCallback(async (value: boolean) => {
    setPending(value);
    setFailed(false);
    try {
      setUser(await updateNotificationPreferences({ space_activity: value }));
    } catch {
      setFailed(true);
    } finally {
      setPending(null);
    }
  }, [setUser]);

  // ── 기념일 알림(기기 알림이라 이 휴대폰에만 저장한다) ─────────────────────────
  const [milestones, setMilestones] = useState(true);
  useEffect(() => { milestoneRemindersOn().then(setMilestones).catch(() => undefined); }, []);
  const toggleMilestones = useCallback(async (value: boolean) => {
    setMilestones(value);
    setFailed(false);
    try {
      await setMilestoneRemindersOn(value);
      await syncMilestoneReminders(useCoupleStore.getState().couples, t);
    } catch {
      setFailed(true);
    }
  }, [t]);

  const label = t('notification.partner_change');
  return (
    <CrayonScreen title={t('couple.my_notifications')}>
      <CrayonBox seed={79} style={SETTINGS_CARD}>
        <CrayonRow
          label={label}
          right={<CrayonSwitch value={pending ?? saved} onChange={(v) => { void toggle(v); }} disabled={pending !== null} label={label} testID="notif-partner-change" />}
          last={Platform.OS === 'web'}
        />
        {Platform.OS !== 'web' && (
          <CrayonRow
            label={t('couple.r_toggle')}
            right={<CrayonSwitch value={milestones} onChange={(v) => { void toggleMilestones(v); }} label={t('couple.r_toggle')} testID="notif-milestones" />}
            last
          />
        )}
      </CrayonBox>
      {failed && <Text style={styles.error}>{t('notification.save_failed')}</Text>}

      {Platform.OS === 'web' && webPushPerm !== 'unsupported' && webPushPerm !== 'granted' && (
        <CrayonButton
          label={webPushPerm === 'denied' ? t('settings.notif_web_blocked') : t('settings.notif_web_enable')}
          onPress={() => { void handleEnableWebPush(); }}
          loading={webPushBusy}
          testID="notif-web-enable"
        />
      )}
      {Platform.OS !== 'web' && <Text style={styles.note}>{t('settings.notif_device_note')}</Text>}
    </CrayonScreen>
  );
}

const styles = StyleSheet.create({
  note: { fontSize: 12, lineHeight: 18, color: CRAYON.inkSub, textAlign: 'center' },
  error: { fontSize: 13, color: CRAYON.danger, textAlign: 'center' },
});
