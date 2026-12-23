/**
 * creditService — Read the user's ad-earned AI credits.
 *
 * The credit column (`users.ai_ad_credits`) is incremented server-side by the
 * `reward-credit` Edge Function after AdMob SSV verification, and spent
 * server-side by `_shared/quota.ts`. The client only READS its own balance
 * (016 의 트리거가 앱의 쓰기를 막는다).
 *
 * We go through a service layer (never supabase.from() from a component) so
 * that the adapter boundary is respected (CLAUDE.md absolute rule) and we can
 * swap the storage backend without touching UI code.
 *
 * Sprint 14 TASK-1403
 */

import { supabase, getCurrentUserId } from '@/lib/supabase';

// supabase-js Database typing is incomplete for Relationships, so we cast locally.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const supa = supabase as any;

/**
 * 광고를 보고 받은 AI 횟수를 읽는다. 로그인 전이면 0.
 * @throws 못 읽으면 던진다 — 0 으로 돌려주면 인터넷이 잠깐 끊긴 사이 받은 횟수가 사라져 보인다
 */
export async function fetchAdCreditBalance(): Promise<number> {
  const userId = await getCurrentUserId();
  if (!userId) return 0;

  const { data, error } = await supa
    .from('users')
    .select('ai_ad_credits')
    .eq('id', userId)
    .single() as { data: { ai_ad_credits: number } | null; error: Error | null };

  if (error) throw error;
  return data?.ai_ad_credits ?? 0;
}
