/**
 * QuotaExceededSheet — Bottom-sheet shown when the user hits the free AI
 * quota. Offers two paths:
 *   1. Watch a rewarded ad → earn AI credits (AdMob) — hidden when ads are
 *      unavailable on the current platform (e.g. web, Android before the key
 *      ships, offline).
 *   2. Upgrade to Pro (existing paywall flow).
 *
 * Sprint 14 TASK-1404
 */

import { useCallback, useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonSheet } from '@/components/couple/CrayonSheet';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { useRewardedAd } from '@/hooks/useRewardedAd';
import { useSubscriptionStore } from '@/stores/subscriptionStore';
import { useAuthStore } from '@/stores/authStore';

// ─── Constants ────────────────────────────────────────────────────────────────

/**
 * Credits granted per successful rewarded ad view. Kept in sync with the
 * `reward-credit` Edge Function. If you change this, update the function too
 * — the server is the source of truth; clients just render an optimistic UI.
 */
const CREDITS_PER_AD = 2;

/** 광고를 다 본 뒤 받은 횟수가 서버에 들어올 때까지 다시 읽는 횟수 · 간격(ms) — Google 이 서버에 알려 주기까지 몇 초 걸린다 */
const CREDIT_POLL_TRIES = 6;
const CREDIT_POLL_GAP_MS = 1500;

// ─── Props ────────────────────────────────────────────────────────────────────

export interface QuotaExceededSheetProps {
  /** Whether the sheet is visible. */
  visible: boolean;
  /** Called when the sheet should close (overlay tap, close btn, reward earned). */
  onClose: () => void;
  /**
   * Optional callback when the user successfully earns credits from the ad.
   * Typically used by the caller to retry the AI call immediately.
   */
  onRewardEarned?: () => void;
}

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * Modal bottom-sheet presenting the watch-an-ad / upgrade-to-Pro choice.
 */
export function QuotaExceededSheet({
  visible,
  onClose,
  onRewardEarned,
}: QuotaExceededSheetProps) {
  const { t } = useTranslation();

  // Pass the authenticated user id into the rewarded-ad flow so AdMob's SSV
  // callback echoes it back as `custom_data` — the reward-credit Edge Function
  // requires it to attribute the reward to the correct user.
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const rewarded = useRewardedAd(userId);
  const refreshCredits = useSubscriptionStore((s) => s.refreshCredits);

  const [watching, setWatching] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // ── Handlers ───────────────────────────────────────────────────────────────

  const handleWatchAd = useCallback(async () => {
    if (watching) return;
    setWatching(true);
    setError(null);

    try {
      const earned = await rewarded.show();
      if (earned) {
        // Build-75 LEAD: dev (TestIds) 는 AdMob SSV 콜백이 없어 server
        // 측 credit 가 안 늘어나 refreshCredits 가 stale. 로컬에서 optimistic
        // 으로 +CREDITS_PER_AD 적용해 사용자가 즉시 +n 변화를 확인할 수
        // 있게 한다. production 은 server SSV 가 권위.
        if (__DEV__) {
          useSubscriptionStore.setState((s) => ({
            adCredits: s.adCredits + CREDITS_PER_AD,
          }));
        } else {
          // 받은 횟수는 Google → reward-credit 이 서버에 적는다. 늘어난 것이 보일 때까지 몇 번 다시 읽는다.
          // 끝내 안 보이면 그냥 닫는다 — 다음에 보낼 때 입력 바가 한 번 더 확인한다.
          const before = useSubscriptionStore.getState().adCredits;
          for (let i = 0; i < CREDIT_POLL_TRIES; i += 1) {
            await refreshCredits();
            if (useSubscriptionStore.getState().adCredits > before) break;
            await new Promise((resolve) => setTimeout(resolve, CREDIT_POLL_GAP_MS));
          }
        }
        onRewardEarned?.();
        onClose();
      } else {
        setError(t('ads.watch_failed'));
      }
    } catch {
      setError(t('ads.watch_failed'));
    } finally {
      setWatching(false);
    }
  }, [rewarded, watching, refreshCredits, onRewardEarned, onClose, t]);

  const handleUpgrade = useCallback(() => {
    onClose();
    router.push('/subscription/paywall');
  }, [onClose]);

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <CrayonSheet visible={visible} onClose={onClose} testID="ai-quota">
      <Text style={styles.title}>{t('ai.quota_exceeded_title')}</Text>
      {error !== null && <Text style={styles.error}>{error}</Text>}

      {/* 광고 — 광고를 못 받는 곳(웹 등)에서는 없다. 그때는 Pro 가 주 버튼 */}
      {rewarded.isAvailable && (
        <CrayonButton
          label={t('ads.watch_to_unlock')}
          icon={<Ionicons name="play" size={18} color={CRAYON.onCoral} />}
          onPress={() => { void handleWatchAd(); }}
          disabled={!rewarded.isLoaded}
          loading={watching}
          testID="ai-quota-ad"
        />
      )}
      <CrayonButton
        label={t('ai.upgrade_cta')}
        variant={rewarded.isAvailable ? 'secondary' : 'primary'}
        onPress={handleUpgrade}
        testID="ai-quota-pro"
      />
      <Pressable onPress={onClose} style={styles.close} accessibilityRole="button">
        <Text style={styles.closeText}>{t('common.close')}</Text>
      </Pressable>
    </CrayonSheet>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 26, color: CRAYON.ink, textAlign: 'center', paddingVertical: 4 },
  error: { fontSize: 13, color: CRAYON.danger, textAlign: 'center' },
  close: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontSize: 15, color: CRAYON.inkSub },
});
