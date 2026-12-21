/**
 * reactivation-push Edge Function — v1.3.0
 *
 * 비활성 사용자에게 재참여 푸시 발송.
 *
 * 대상 조건 (모두 충족):
 *   1. 가입 (auth.users.created_at) 후 7일 이상 경과
 *   2. 최근 7일 이내 일정·질문 답·사진·그림을 하나도 안 올림 (활동 없음)
 *   3. users.push_token 보유
 *   4. reactivation_pushes 에 최근 14일 발송 이력 없음 (cooldown)
 *
 * 메시지(2.0): «오늘의 질문이 도착했어요» — 받는 사람 앱 언어(users.locale, 없으면 한국어)
 * 🔴 2.0 이 공개되는 날 배포할 것 — 1.5.2 앱에는 오늘의 질문이 없다.
 *
 * 호출 방식:
 *   - pg_cron 이 매일 KST 18:00 (09:00 UTC) 에 호출
 *   - 또는 LEAD 가 수동 트리거 (admin endpoint 미지원, service_role JWT 필요)
 *
 * Security:
 *   - service_role 토큰만 허용. anon/authenticated 거부.
 *   - DRY_RUN=true 환경변수 시 실제 발송 대신 list 만 반환.
 */

import { createClient } from 'npm:@supabase/supabase-js';
// @ts-ignore — Deno 는 배포 시점에 상대 경로를 해석한다.
import { requireSharedSecret } from '../_shared/serviceAuth.ts';
import { expoAuthHeader } from '../_shared/expoPush.ts';

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const INACTIVE_DAYS = 7;
const COOLDOWN_DAYS = 14;

/** 활동으로 치는 표(사람 칸, 만든 때는 모두 created_at) */
const ACTIVITY = [['events', 'user_id'], ['couple_answers', 'user_id'], ['couple_photos', 'uploaded_by'], ['couple_drawings', 'sender_id']] as const;

/** 언어별 문구 */
const MESSAGE = {
  ko: { title: '오늘의 질문이 도착했어요', body: '둘 다 답하면 편지가 열려요.' },
  en: { title: "Today's question is here", body: 'The letter opens when you both answer.' },
  ja: { title: '今日の質問が届きました', body: 'ふたりが答えると手紙が開きます。' },
  zh: { title: '今天的问题来了', body: '两个人都回答，信就会打开。' },
} as const;

interface ExpoPushTicket {
  status: 'ok' | 'error';
  id?: string;
  message?: string;
}

interface ExpoPushResponse {
  data?: ExpoPushTicket | ExpoPushTicket[];
  errors?: Array<{ message: string }>;
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return new Response('Method Not Allowed', { status: 405 });
  }

  // 🔴 2026-09-09: 여기는 service_role 을 기대했지만 **cron 은 그걸 보낸 적이
  //    없다.** cron 이 `current_setting('app.settings.service_role_key', true)`
  //    를 쓰는데 그 파라미터가 존재하지 않아 NULL → 헤더가 빈 값이었다.
  //    missing_ok=true 라 SQL 은 "succeeded" 로 찍혀서 여태 안 드러났다.
  //    → dispatch-notifications 와 같은 공유 시크릿 방식으로 통일한다.
  const denied = requireSharedSecret(req, 'REACTIVATION_SECRET');
  if (denied) return denied;

  const dryRun = Deno.env.get('DRY_RUN') === 'true';

  // DB 접근용 service_role — 위 호출자 인증과는 별개다(인증은 공유 시크릿).
  const sb = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
  );

  const now = Date.now();
  const cutoffSignup = new Date(now - INACTIVE_DAYS * 24 * 3600 * 1000).toISOString();
  const cutoffActivity = cutoffSignup;
  const cutoffCooldown = new Date(now - COOLDOWN_DAYS * 24 * 3600 * 1000).toISOString();

  // 1. 가입 7일+ 사용자 + push_token 보유 사용자 후보 fetch.
  //    auth.users + users (push_token) JOIN 은 RPC 가 깔끔하지만 단일 쿼리로
  //    처리: users 테이블의 created_at 이 auth.users 와 동기화돼 있다고 가정
  //    (서비스 초기 트리거가 둘을 함께 채움). 안 그러면 listUsers 로 우회.
  const { data: candidates, error: candErr } = await sb
    .from('users')
    .select('id, push_token, created_at, locale')
    .not('push_token', 'is', null)
    .lt('created_at', cutoffSignup);

  if (candErr) {
    return new Response(JSON.stringify({ error: candErr.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  if (!candidates || candidates.length === 0) {
    return new Response(JSON.stringify({ ok: true, candidates: 0, sent: 0 }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // 2. 최근에 활동했거나 얼마 전 이미 보낸 사람은 뺀다 — 표마다 한 번씩만 읽는다(사람마다 읽으면 후보가 늘수록 느려진다)
  const ids = candidates.map((c) => c.id as string);
  const reads = await Promise.all([
    ...ACTIVITY.map(([table, column]) => sb.from(table).select(column).in(column, ids).gte('created_at', cutoffActivity)),
    sb.from('reactivation_pushes').select('user_id').in('user_id', ids).gte('sent_at', cutoffCooldown),
  ]);
  const failed = reads.find((r) => r.error);
  if (failed?.error) {
    // 못 읽은 채 보내면 활동 중인 사람에게도 간다 → 보내지 않는다
    return new Response(JSON.stringify({ error: failed.error.message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  const skip = new Set(reads.flatMap((r) => ((r.data ?? []) as unknown as Record<string, string>[]).map((row) => Object.values(row)[0])));
  const targetUserIds = ids.filter((id) => !skip.has(id));

  if (dryRun) {
    return new Response(JSON.stringify({ ok: true, dryRun: true, targets: targetUserIds }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  // 3. 실제 push 발송.
  let sentOk = 0;
  let sentFail = 0;
  for (const userId of targetUserIds) {
    const c = candidates.find((x) => x.id === userId);
    if (!c?.push_token) {
      await sb.from('reactivation_pushes').insert({
        user_id: userId,
        status: 'no_token',
      });
      sentFail += 1;
      continue;
    }

    try {
      const resp = await fetch(EXPO_PUSH_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          // Expo 푸시 인증 헤더(강화 보안 대비) — EXPO_ACCESS_TOKEN 이 있을 때만 붙는다.
          ...expoAuthHeader(),
        },
        body: JSON.stringify({
          to: c.push_token,
          ...(MESSAGE[c.locale as keyof typeof MESSAGE] ?? MESSAGE.ko),
          sound: 'default',
          data: { type: 'reactivation' },
        }),
      });
      const json = (await resp.json()) as ExpoPushResponse;
      const ticket = Array.isArray(json.data) ? json.data[0] : json.data;
      const ok = ticket?.status === 'ok';
      await sb.from('reactivation_pushes').insert({
        user_id: userId,
        status: ok ? 'ok' : 'error',
        error_message: ok ? null : (ticket?.message ?? json.errors?.[0]?.message ?? 'unknown'),
      });
      if (ok) sentOk += 1;
      else sentFail += 1;
    } catch (err) {
      await sb.from('reactivation_pushes').insert({
        user_id: userId,
        status: 'error',
        error_message: err instanceof Error ? err.message : String(err),
      });
      sentFail += 1;
    }
  }

  return new Response(
    JSON.stringify({
      ok: true,
      candidates: candidates.length,
      targets: targetUserIds.length,
      sent: sentOk,
      failed: sentFail,
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
});
