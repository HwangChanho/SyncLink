/**
 * 앱 잠금 — 두 줄: 얼굴·지문(스위치) · 숫자 4자리(다음 화면).
 * 켜면 앱이 뒤로 갔다 돌아올 때 잠금 화면이 덮는다(app/_layout 의 LockOverlay).
 *
 * Route: /settings/app-lock
 */

import { useCallback, useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonRow } from '@/components/couple/CrayonRow';
import { CrayonScreen } from '@/components/couple/CrayonScreen';
import { CrayonSwitch } from '@/components/couple/CrayonSwitch';
import { SETTINGS_CARD } from '@/constants/coupleTheme';
import { useAppLockStore } from '@/stores/appLockStore';
import { isBiometricAvailable, authenticate } from '@/services/appLockService';

// ─── Component ────────────────────────────────────────────────────────────────

export default function AppLockScreen() {
  const { t } = useTranslation();

  const { isEnabled, setEnabled, pinEnabled } = useAppLockStore();

  /** True while checking biometric availability on mount. */
  const [isChecking, setIsChecking] = useState(true);
  /** True if the device supports biometrics. */
  const [biometricAvailable, setBiometricAvailable] = useState(false);
  /** True during the toggle save operation. */
  const [isSaving, setIsSaving] = useState(false);

  // Check biometric availability once on mount
  useEffect(() => {
    isBiometricAvailable()
      .then(setBiometricAvailable)
      .catch(() => setBiometricAvailable(false))
      .finally(() => setIsChecking(false));
  }, []);

  /**
   * Handle toggle change:
   *  - Enabling: prompt for auth first to confirm biometrics work.
   *  - Disabling: require auth before allowing the user to turn it off.
   */
  const handleToggle = useCallback(async (value: boolean) => {
    setIsSaving(true);
    try {
      // Always require authentication before changing the lock state
      const result = await authenticate(t('settings.authenticate'));
      if (!result.success) {
        Alert.alert(t('common.error'), result.error ?? t('common.unknown_error'));
        return;
      }

      await setEnabled(value);
    } catch (err) {
      Alert.alert(t('common.error'), err instanceof Error ? err.message : t('common.unknown_error'));
    } finally {
      setIsSaving(false);
    }
  }, [setEnabled, t]);

  // ─── Render ──────────────────────────────────────────────────────────────

  const bioLabel = t('settings.lock_bio');
  return (
    <CrayonScreen title={t('couple.my_app_lock')}>
      <CrayonBox seed={101} style={SETTINGS_CARD}>
        <CrayonRow
          label={bioLabel}
          sub={!isChecking && !biometricAvailable ? t('settings.lock_bio_none') : undefined}
          right={(
            <CrayonSwitch
              value={isEnabled}
              onChange={(v) => { void handleToggle(v); }}
              disabled={isChecking || !biometricAvailable || isSaving}
              label={bioLabel}
              testID="app-lock-bio"
            />
          )}
        />
        <CrayonRow
          label={t('settings.lock_pin')}
          value={pinEnabled ? t('settings.lock_on') : undefined}
          onPress={() => router.push('/settings/pin')}
          last
          testID="app-lock-pin"
        />
      </CrayonBox>
    </CrayonScreen>
  );
}
