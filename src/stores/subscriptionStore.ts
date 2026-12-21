/**
 * Subscription store — manages the user's plan and AI usage limits.
 *
 * Responsibilities:
 *  - Track the current plan ('free' | 'pro')
 *  - Count daily AI fallback calls (Free: 5 per day)
 *  - Count weekly review uses per month (Free: 1 per month)
 *  - Auto-reset daily counter at midnight (based on lastResetDate)
 *  - Persist state to AsyncStorage so it survives app restarts
 *
 * Usage:
 *  ```tsx
 *  const { canUseAI, consumeAI } = useSubscriptionStore();
 *  if (!canUseAI()) { router.push('/subscription/paywall'); return; }
 *  consumeAI();
 *  ```
 *
 * Note: Actual payment integration (RevenueCat / react-native-purchases)
 * is deferred to v1.1. This sprint implements the UI gating layer only.
 *
 * TASK-505 (Sprint 5)
 */

import { create } from 'zustand';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  consumeAdCreditRemote,
  fetchAdCreditBalance,
} from '@/services/creditService';
import { getPartnerIsPro } from '@/services/couplePlanService';
import { FREE_AI_DAILY_LIMIT } from '@/constants/config';

// ─── Constants ────────────────────────────────────────────────────────────────

/** AsyncStorage key for persisting subscription state. */
const SUBSCRIPTION_STORAGE_KEY = 'synclink:subscription';

// 한도 상수를 config에서 재-export (편의)
export { FREE_AI_DAILY_LIMIT };

// ─── Types ────────────────────────────────────────────────────────────────────

export type SubscriptionPlan = 'free' | 'pro';

/**
 * Outcome of a `canUseAI()` check — richer than a boolean so the UI can
 * render different CTAs for each reason.
 *   - 'ok'        : plan allows AI right now (Pro, under quota, or has credits)
 *   - 'quota'     : free daily quota is exhausted but ad credits can fill in
 *   - 'no-credit' : no quota AND no credits → must upgrade or watch an ad
 *
 * Sprint 14 TASK-1403
 */
export interface CanUseAIResult {
  allowed: boolean;
  reason: 'ok' | 'quota' | 'no-credit';
}

interface SubscriptionState {
  /**
   * 화면이 보는 실제 요금제 — 내 구독 또는 커플 상대 구독 중 하나라도 Pro 면 'pro'
   * (2.0 «한 명이 결제하면 둘 다»). 광고·AI 한도·결제 화면은 모두 이 값을 본다.
   */
  plan: SubscriptionPlan;

  /** 내 구독만(스토어 결제·운영자 승급). plan 을 다시 셈할 때 쓴다. */
  ownPlan: SubscriptionPlan;

  /** 커플 상대가 Pro 인가 — «○○님 덕분에 Pro» 를 가르는 값 */
  partnerPro: boolean;

  /**
   * Number of AI fallback calls made today.
   * Resets automatically at midnight via lastResetDate comparison.
   */
  aiUsageToday: number;

  /**
   * Date string (YYYY-MM-DD) of the last reset.
   * Used to detect midnight rollover and reset aiUsageToday.
   */
  lastResetDate: string;

  /**
   * Ad-earned AI credits. Incremented by the `reward-credit` Edge Function
   * after AdMob SSV verification, decremented locally by `consumeAdCredit()`.
   * Loaded from Supabase via `refreshCredits()` — the store does NOT persist
   * this to AsyncStorage because the source of truth is the server.
   * Sprint 14 TASK-1403.
   */
  adCredits: number;

  // ── Actions ─────────────────────────────────────────────────────────────────

  /**
   * Check if the user can make an AI fallback call right now.
   *
   * Returns a richer `CanUseAIResult` so the UI can distinguish between:
   *   - 'ok'       : call is allowed (Pro, within quota, or ad credits available)
   *   - 'quota'    : quota exhausted — offer ad CTA (credits can cover)
   *   - 'no-credit': quota exhausted AND no credits — paywall or ad CTA
   *
   * Also triggers a midnight reset if the date has changed since last check.
   * Sprint 14 TASK-1403 — upgraded return type from boolean.
   */
  canUseAI: () => CanUseAIResult;

  /**
   * Record one AI fallback call. Increments aiUsageToday up to the free daily
   * limit; once the quota is exhausted the call consumes one ad credit
   * instead (local optimistic decrement + server update).
   *
   * Safe to call without checking `canUseAI()` first — no-ops if neither
   * quota nor credits are available. Sprint 14 TASK-1403.
   */
  consumeAI: () => Promise<void>;

  /** Refresh `adCredits` from Supabase. Sprint 14 TASK-1403. */
  refreshCredits: () => Promise<void>;

  /**
   * Decrement the ad credit balance by 1 (optimistic local update + server
   * write). Safe to call when the balance is 0 (no-op, no server call).
   * Returns true if a credit was consumed, false otherwise.
   * Sprint 14 TASK-1403.
   */
  consumeAdCredit: () => Promise<boolean>;

  /**
   * 내 구독(ownPlan)을 바꾼다. 상대가 Pro 면 plan 은 그대로 'pro' 다.
   * In v1.1, this will be called by the RevenueCat webhook listener.
   *
   * @param plan - New plan to apply
   */
  setPlan: (plan: SubscriptionPlan) => void;

  /** 상대 Pro 여부를 바꾼다(로그아웃·커플 없음 = false). plan 도 함께 다시 셈한다. */
  setPartnerPro: (partnerPro: boolean) => void;

  /** 상대 Pro 여부를 서버에서 다시 읽는다. 실패하면 옛 값을 유지한다(오프라인에서 Pro 가 풀리지 않게). */
  refreshPartnerPro: () => Promise<void>;

  /**
   * Load persisted state from AsyncStorage (called once at app startup).
   * Merges saved state with any midnight reset needed.
   */
  hydrate: () => Promise<void>;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Returns today's date as a YYYY-MM-DD string in local time. */
function todayString(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Persists subscription state fields to AsyncStorage (fire-and-forget). */
function persist(state: Partial<SubscriptionState>): void {
  AsyncStorage.setItem(SUBSCRIPTION_STORAGE_KEY, JSON.stringify(state)).catch(() => {
    // Storage failure is non-critical — state is still correct in memory
  });
}

// (mirrorPlanToServer removed — server-authoritative plan now comes from
//  the RevenueCat webhook + LEAD admin tooling. Migration 016's trigger
//  rejects client-side writes to subscription_plan / is_admin /
//  ai_ad_credits anyway, so calling it would only generate noise.)

/**
 * 실제 요금제 셈 — 둘 중 하나라도 Pro 면 Pro.
 * @param ownPlan    - 내 구독
 * @param partnerPro - 상대가 Pro 인가
 */
function effectivePlan(ownPlan: SubscriptionPlan, partnerPro: boolean): SubscriptionPlan {
  return ownPlan === 'pro' || partnerPro ? 'pro' : 'free';
}

// ─── Store ────────────────────────────────────────────────────────────────────

export const useSubscriptionStore = create<SubscriptionState>((set, get) => ({
  plan: 'free',
  ownPlan: 'free',
  partnerPro: false,
  aiUsageToday: 0,
  lastResetDate: todayString(),
  adCredits: 0,

  canUseAI: (): CanUseAIResult => {
    const state = get();

    // Pro plan: unlimited — no need to track quotas
    if (state.plan === 'pro') return { allowed: true, reason: 'ok' };

    // Auto-reset at midnight: if lastResetDate is not today, reset counter
    const today = todayString();
    if (state.lastResetDate !== today) {
      set({ aiUsageToday: 0, lastResetDate: today });
      persist({ ...get(), aiUsageToday: 0, lastResetDate: today });
      return { allowed: true, reason: 'ok' };
    }

    // Under the free daily quota → allowed directly.
    if (state.aiUsageToday < FREE_AI_DAILY_LIMIT) {
      return { allowed: true, reason: 'ok' };
    }

    // Quota exhausted — can we fall back to ad credits?
    if (state.adCredits > 0) {
      return { allowed: true, reason: 'quota' };
    }

    // No quota and no credits → must upgrade or watch an ad to earn credits.
    return { allowed: false, reason: 'no-credit' };
  },

  consumeAI: async () => {
    const state = get();
    const today = todayString();

    // Also handle midnight rollover here in case canUseAI wasn't called first
    const currentUsage = state.lastResetDate === today ? state.aiUsageToday : 0;

    // Pro or within free quota: bump the daily counter.
    if (state.plan === 'pro' || currentUsage < FREE_AI_DAILY_LIMIT) {
      const next = { aiUsageToday: currentUsage + 1, lastResetDate: today };
      set(next);
      persist({ ...state, ...next });
      return;
    }

    // Free user past quota → attempt to consume an ad credit.
    if (state.adCredits > 0) {
      await get().consumeAdCredit();
    }
    // If neither branch fired, the UI should have already blocked the call
    // via canUseAI() — we silently no-op to avoid corrupting any counters.
  },

  refreshCredits: async () => {
    try {
      const balance = await fetchAdCreditBalance();
      set({ adCredits: balance });
    } catch {
      // Non-fatal — keep existing (possibly stale) balance.
    }
  },

  consumeAdCredit: async () => {
    const state = get();
    if (state.adCredits <= 0) return false;

    // Optimistic local decrement — revert on server failure.
    set({ adCredits: state.adCredits - 1 });
    const newRemote = await consumeAdCreditRemote();
    if (newRemote === null) {
      // Rollback on error so we don't lose a credit.
      set({ adCredits: state.adCredits });
      return false;
    }
    // Keep server value authoritative in case of drift.
    set({ adCredits: newRemote });
    return true;
  },

  setPlan: (plan: SubscriptionPlan) => {
    set({ ownPlan: plan, plan: effectivePlan(plan, get().partnerPro) });
    persist(get());
    // NOTE: we used to mirror this into users.subscription_plan from the
    // client. That path is now blocked by the
    // protect_user_privileged_columns trigger (migration 016) — the
    // server-authoritative source is the RevenueCat → Supabase webhook
    // (Sprint 18) and the LEAD's manual SQL update via Supabase Studio.
    // The local plan flag is still useful for instant UX after a
    // RevenueCat purchase; the next session refresh from the server
    // reconciles authoritative state.
  },

  setPartnerPro: (partnerPro: boolean) => {
    if (get().partnerPro === partnerPro) return;
    set({ partnerPro, plan: effectivePlan(get().ownPlan, partnerPro) });
    persist(get());
  },

  refreshPartnerPro: async () => {
    try {
      get().setPartnerPro(await getPartnerIsPro());
    } catch {
      // 못 읽음(오프라인 등) — 옛 값 유지. 서버 한도가 최종 판정이라 여기서 틀려도 새는 것은 없다.
    }
  },

  hydrate: async () => {
    try {
      const raw = await AsyncStorage.getItem(SUBSCRIPTION_STORAGE_KEY);
      if (!raw) return;

      const saved: Partial<SubscriptionState> = JSON.parse(raw);
      const today = todayString();

      // Apply midnight reset if needed
      const aiUsageToday = saved.lastResetDate === today
        ? (saved.aiUsageToday ?? 0)
        : 0;
      const lastResetDate = today;

      // 2.0 전 저장본에는 ownPlan 이 없다 — 그때 plan 은 곧 내 구독이었다
      const ownPlan = saved.ownPlan ?? saved.plan ?? 'free';
      const partnerPro = saved.partnerPro ?? false;

      set({
        ownPlan,
        partnerPro,
        plan: effectivePlan(ownPlan, partnerPro),
        aiUsageToday,
        lastResetDate,
      });
    } catch {
      // Corrupted storage — use defaults (already set at store creation)
    }
  },
}));
