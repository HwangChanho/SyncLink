/**
 * ai-credit-check Edge Function — Claude API 크레딧 선제 점검 (proactive).
 *
 * pg_cron 이 매일 호출. Anthropic 에 최소 요청을 보내 크레딧이 남았는지 확인하고,
 * 소진(결제 문제) 감지 시 LEAD 에게 이메일 알림(24h dedup). 사용자가 AI 기능을
 * 쓰기 "전에" 미리 알 수 있게 한다.
 *
 * 보안: cron 이 Vault 의 `ai_credit_check_secret` 을 Bearer 로 보내고, 핸들러가
 *       AI_CREDIT_CHECK_SECRET 환경변수와 대조한다(requireSharedSecret · fail-closed).
 *       고정 시크릿은 JWT 가 아니므로 config.toml 에 verify_jwt = false 가 함께 있어야 한다.
 *       🔴 2026-11-29 이전: cron 이 `current_setting('app.settings.service_role_key', true)`
 *       (NULL)를 읽어 Authorization 헤더 없이 나갔고, 게이트웨이가 매일
 *       401 UNAUTHORIZED_NO_AUTH_HEADER 로 막았다 — 선제 점검이 한 번도 돌지 않았다.
 *
 * Env: ANTHROPIC_API_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 *      RESEND_API_KEY, ADMIN_NOTIFY_EMAIL, AI_CREDIT_CHECK_SECRET
 */

import Anthropic from 'npm:@anthropic-ai/sdk';
import { createClient } from 'npm:@supabase/supabase-js';
// @ts-expect-error: Deno import map — deploy 시 해석.
import { isCreditError, alertCreditExhausted } from '../_shared/aiHealth.ts';
// @ts-ignore — Deno 는 배포 시점에 상대 경로를 해석한다(reactivation-push 와 같은 표기).
import { requireSharedSecret } from '../_shared/serviceAuth.ts';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  // 호출자 검증 — cron 만 부를 수 있다. DB·Anthropic 호출보다 먼저 와야 한다.
  // 🔴 반환값을 반드시 조기 반환할 것(버리면 검증이 없는 것과 같다).
  const denied = requireSharedSecret(req, 'AI_CREDIT_CHECK_SECRET');
  if (denied) return denied;

  const adminClient = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    { auth: { autoRefreshToken: false, persistSession: false } },
  );

  const apiKey = Deno.env.get('ANTHROPIC_API_KEY');
  if (!apiKey) return json({ ok: false, error: 'no_api_key' }, 500);

  const anthropic = new Anthropic({ apiKey });

  try {
    // 최소 요청(가장 싼 모델, 1 토큰) — 정상이면 크레딧 OK.
    await anthropic.messages.create({
      model: 'claude-haiku-4-5-20251001',
      max_tokens: 1,
      messages: [{ role: 'user', content: 'ping' }],
    });
    return json({ ok: true, credit: 'ok' });
  } catch (err) {
    if (isCreditError(err)) {
      const sent = await alertCreditExhausted(adminClient, { fn: 'ai-credit-check (proactive cron)' });
      // sent=false 면 dedup(24h 내 이미 발송)으로 메일 생략됨 — 정상.
      return json({ ok: false, credit: 'exhausted', emailSent: sent }, 200);
    }
    // 그 외 에러(일시적 등)는 알림 없이 로깅만.
    console.error('[ai-credit-check] non-credit error:', err instanceof Error ? err.message : String(err));
    return json({ ok: false, error: 'other' }, 200);
  }
});
