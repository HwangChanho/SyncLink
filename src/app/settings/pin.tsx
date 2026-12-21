/**
 * PIN settings screen.
 *
 * Flow:
 *   - No PIN yet: "Enter new" → "Confirm" → save & enable.
 *   - PIN exists + enabled: disable / change 둘 다 "Enter current" 를 먼저 묻는다(잠깐 빌린 사람이 번호를 바꿔 주인을 못 들어오게 하지 못하도록).
 *   - PIN exists but disabled: show "enable" / "change" / "remove" options.
 *
 * Route: /settings/pin
 * Sprint 15 TASK-1510.
 */

import { useCallback, useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonRow } from '@/components/couple/CrayonRow';
import { CrayonScreen } from '@/components/couple/CrayonScreen';
import { SETTINGS_CARD } from '@/constants/coupleTheme';
import { useAppLockStore } from '@/stores/appLockStore';
import { clearPin, hasPin, setPin, verifyPin } from '@/services/pinLockService';
import { PinPad } from '@/components/common/PinPad';

// ─── Types ────────────────────────────────────────────────────────────────────

/**
 * Internal state machine for the setup / change / disable flow. Separate
 * from React state to keep the render logic a single switch statement.
 */
type Step =
  | 'menu'            // options screen (existing PIN)
  | 'enter_new'       // first step of setting a fresh PIN
  | 'confirm_new'     // second step — confirm match
  | 'verify_change'   // confirm ownership before change
  | 'verify_disable'  // confirm ownership before disable
  | 'change_new'      // new PIN after verifying current
  | 'change_confirm'; // confirm new PIN

// ─── Component ────────────────────────────────────────────────────────────────

export default function PinSettingsScreen() {
  const { t } = useTranslation();

  const setPinEnabled  = useAppLockStore((s) => s.setPinEnabled);

  /** True once we know whether a PIN has ever been set on this device. */
  const [hasSaved, setHasSaved] = useState<boolean | null>(null);
  const [step, setStep]         = useState<Step>('menu');
  /** Buffered first PIN entry during setup/change (pre-confirmation). */
  const [draftPin, setDraftPin] = useState<string | null>(null);
  const [error, setError]       = useState<string | null>(null);
  /** Bumped every time we want the PinPad to clear its in-progress input. */
  const [resetKey, setResetKey] = useState(0);

  // Decide the initial step once the storage read completes.
  useEffect(() => {
    void hasPin().then((exists) => {
      setHasSaved(exists);
      setStep(exists ? 'menu' : 'enter_new');
    });
  }, []);

  // ─── Handlers ──────────────────────────────────────────────────────────────

  const bumpReset = useCallback(() => setResetKey((k) => k + 1), []);

  /** Handle the very first PIN entry when no prior PIN exists. */
  const handleEnterNew = useCallback((pin: string) => {
    setDraftPin(pin);
    setError(null);
    setStep('confirm_new');
    bumpReset();
  }, [bumpReset]);

  /** Handle the confirmation entry during initial setup. */
  const handleConfirmNew = useCallback(async (confirm: string) => {
    if (!draftPin || draftPin !== confirm) {
      setError(t('pin_lock.mismatch'));
      setDraftPin(null);
      setStep('enter_new');
      bumpReset();
      return;
    }
    try {
      await setPin(draftPin);
      await setPinEnabled(true);
      Alert.alert(t('pin_lock.title'), t('pin_lock.success'));
      router.back();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      bumpReset();
    }
  }, [draftPin, setPinEnabled, t, bumpReset]);

  /** Verify current PIN before allowing change / disable actions. */
  const handleVerifyCurrent = useCallback(async (
    pin: string,
    onSuccess: () => void,
  ) => {
    const ok = await verifyPin(pin);
    if (!ok) {
      setError(t('pin_lock.incorrect'));
      bumpReset();
      return;
    }
    setError(null);
    onSuccess();
  }, [t, bumpReset]);

  /** Disable PIN lock (after verifying current). */
  const handleDisable = useCallback(async () => {
    await clearPin();
    await setPinEnabled(false);
    setHasSaved(false);
    Alert.alert(t('pin_lock.title'), t('pin_lock.disabled'));
    router.back();
  }, [setPinEnabled, t]);

  // ─── Step dispatcher ───────────────────────────────────────────────────────

  const renderStep = () => {
    switch (step) {
      case 'menu':
        // 이미 비밀번호가 있을 때 — 바꾸기 · 끄기 두 줄
        return (
          <CrayonBox seed={103} style={SETTINGS_CARD}>
            <CrayonRow label={t('pin_lock.change')} onPress={() => { setDraftPin(null); setStep('verify_change'); bumpReset(); }} testID="pin-change" />
            <CrayonRow label={t('pin_lock.disable')} onPress={() => { setStep('verify_disable'); bumpReset(); }} danger last testID="pin-disable" />
          </CrayonBox>
        );

      case 'enter_new':
        return (
          <PinPad
            label={t('pin_lock.set_title')}
            subLabel={error ?? t('pin_lock.enter')}
            subLabelIsError={!!error}
            onChange={(pin) => { if (pin.length === 0) setError(null); }}
            onComplete={handleEnterNew}
            resetKey={resetKey}
          />
        );

      case 'confirm_new':
        return (
          <PinPad
            label={t('pin_lock.set_title')}
            subLabel={t('pin_lock.confirm')}
            onComplete={handleConfirmNew}
            resetKey={resetKey}
          />
        );

      case 'verify_change':
      case 'verify_disable':
        return (
          <PinPad
            label={t('pin_lock.title')}
            subLabel={error ?? t('pin_lock.enter_current')}
            subLabelIsError={!!error}
            onChange={(pin) => { if (pin.length === 0) setError(null); }}
            onComplete={(pin) => void handleVerifyCurrent(pin, () => {
              if (step === 'verify_disable') { void handleDisable(); return; }
              // 바꾸기 — 주인이 맞으니 이제 새 번호를 받는다
              setStep('change_new');
              bumpReset();
            })}
            resetKey={resetKey}
          />
        );

      case 'change_new':
        return (
          <PinPad
            label={t('pin_lock.change')}
            subLabel={error ?? t('pin_lock.enter')}
            subLabelIsError={!!error}
            onChange={(pin) => { if (pin.length === 0) setError(null); }}
            onComplete={(pin) => {
              setDraftPin(pin);
              setStep('change_confirm');
              bumpReset();
            }}
            resetKey={resetKey}
          />
        );

      case 'change_confirm':
        return (
          <PinPad
            label={t('pin_lock.change')}
            subLabel={t('pin_lock.confirm')}
            onComplete={handleConfirmNew}
            resetKey={resetKey}
          />
        );
    }
  };

  return (
    <CrayonScreen title={t('settings.lock_pin')}>
      {hasSaved === null ? null : renderStep()}
    </CrayonScreen>
  );
}
