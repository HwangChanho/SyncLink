/**
 * useRewardedAd — React hook for showing AdMob rewarded ads.
 *
 * Provides:
 *  - `isAvailable`: whether ads can be shown on this platform at all
 *  - `isLoaded`:    whether an ad is currently preloaded and ready
 *  - `show()`:      displays the ad; resolves to true iff the user earned
 *                   the reward (i.e. watched long enough)
 *
 * Usage:
 * ```ts
 * const { isAvailable, isLoaded, show } = useRewardedAd();
 * const handleWatchAd = async () => {
 *   const earned = await show();
 *   if (earned) await refreshCredits();
 * };
 * ```
 *
 * Sprint 14 TASK-1402
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  canShowAds,
  createRewardedAd,
  initAdMob,
  type RewardedAdHandle,
} from '@/services/adService';

export interface UseRewardedAdResult {
  /** Whether this device/platform can show AdMob ads. */
  isAvailable: boolean;
  /** Whether an ad is currently preloaded and immediately showable. */
  isLoaded: boolean;
  /**
   * Show the ad. Resolves to `true` when the user qualified for the reward.
   * Triggers an automatic reload of the next ad on completion.
   */
  show: () => Promise<boolean>;
}

/**
 * React hook wrapping the AdMob rewarded-ad lifecycle. Safe to call on every
 * platform — degrades to a no-op with `isAvailable=false` where ads are not
 * supported (web, Android without a configured key, etc.).
 *
 * @param userId - Current user's UUID. Forwarded to AdMob SSV so the
 *   `reward-credit` Edge Function can credit the right account. Pass `null`
 *   while the auth store is still hydrating; the hook will recreate the
 *   underlying ad instance once the id arrives.
 */
export function useRewardedAd(userId: string | null): UseRewardedAdResult {
  const handleRef = useRef<RewardedAdHandle | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [isAvailable, setIsAvailable] = useState<boolean>(() => canShowAds());

  // Setup on mount (and when userId changes), teardown on unmount.
  // We re-check availability defensively because React may render the
  // component before native modules are linked.
  useEffect(() => {
    let cancelled = false;
    let interval: ReturnType<typeof setInterval> | null = null;

    void (async () => {
      await initAdMob();
      if (cancelled) return;

      const handle = createRewardedAd(userId ?? undefined);
      handleRef.current = handle;
      setIsAvailable(handle !== null);
      if (!handle) return;
      handle.load();
      // SDK 가 «준비됨»을 React 에 알려 주지 않아 계속 본다 — 본 뒤 다음 광고, 실패 뒤 다시 받은 광고도 여기서 잡힌다
      interval = setInterval(() => setIsLoaded(handle.isLoaded()), 500);
    })();

    return () => {
      cancelled = true;
      if (interval) clearInterval(interval);
      handleRef.current?.dispose();
      handleRef.current = null;
      setIsLoaded(false);
    };
  }, [userId]);

  const show = useCallback(async (): Promise<boolean> => {
    const handle = handleRef.current;
    if (!handle) return false;
    const { earned } = await handle.show();
    return earned;
  }, []);

  return { isAvailable, isLoaded, show };
}
