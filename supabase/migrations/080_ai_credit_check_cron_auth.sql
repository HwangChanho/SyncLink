-- Migration 080 — ai-credit-check cron 인증 복구 (2026-11-29).
--
-- ## 무엇이 잘못돼 있었나
--
-- 060 은 `current_setting('app.settings.service_role_key', true)` 를 Bearer 로
-- 보내게 돼 있었다. 그런데 그 설정값은 **NULL** 이다(2026-11-28 조회).
-- `'Bearer ' || NULL` 은 NULL 이라 Authorization 헤더가 통째로 빠진 요청이 나갔고,
-- 게이트웨이가 매일 `401 UNAUTHORIZED_NO_AUTH_HEADER` 로 막았다.
-- → Claude API 크레딧 **선제 점검이 한 번도 돌지 않았다**
--   (함수 로그 11-25·26·27·28 23:00Z 전부 POST 401 — 그보다 앞은 로그 보존 밖).
--
-- 🔴 그런데도 `cron.job_run_details` 는 계속 succeeded 였다 — net.http_post 를
--    **큐에 넣는 데** 성공했기 때문이다. SQL 성공은 HTTP 성공이 아니다.
--    smart-reminder·reactivation-push(09-09)·sync-google-calendar(074, 09-12)가
--    당한 것과 같은 모양이다.
--
-- ## 고치는 방식
--
-- 다른 cron 과 **같은 방식으로 통일**한다 — Vault 의 랜덤 공유 시크릿
-- `ai_credit_check_secret` 을 Bearer 로 보내고, 함수가 `AI_CREDIT_CHECK_SECRET`
-- 환경변수로 대조한다(requireSharedSecret · fail-closed).
-- (service_role 키를 Vault 에 넣지 않는 것이 이 프로젝트의 방침이다.)
--
-- 고정 시크릿은 JWT 가 아니므로 `supabase/config.toml` 의
-- `[functions.ai-credit-check] verify_jwt = false` 가 **함께 있어야** 한다.
-- 둘 중 하나만 있으면 401 이 계속된다.
-- URL 도 하드코딩 대신 다른 cron 처럼 Vault `supabase_url` 에서 읽는다.

-- ─────────────────────────────────────────────────────────────────────────
-- 시크릿이 없으면 여기서 마이그레이션을 **큰 소리로 실패**시킨다.
-- 조용한 NULL 헤더(= 060 의 결함)보다 낫다. 074 와 같은 가드.
-- ─────────────────────────────────────────────────────────────────────────
do $guard$
begin
  if not exists (
    select 1 from vault.decrypted_secrets where name = 'ai_credit_check_secret'
  ) then
    raise exception 'vault secret "ai_credit_check_secret" 가 없다 — cron 이 빈 헤더를 보내게 된다'
      using hint =
        'select vault.create_secret(encode(gen_random_bytes(32), ''hex''), ''ai_credit_check_secret''); '
        '를 먼저 실행하고, 같은 값을 Edge Function 환경변수 AI_CREDIT_CHECK_SECRET 로 설정할 것';
  end if;
end
$guard$;

-- 같은 이름의 cron 이 있으면 지우고 다시 건다 (멱등).
select cron.unschedule('ai-credit-check-daily')
where exists (select 1 from cron.job where jobname = 'ai-credit-check-daily');

select cron.schedule(
  'ai-credit-check-daily',
  '0 23 * * *',                  -- 매일 23:00 UTC = KST 08:00 (060 과 같은 시각)
  $job$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'supabase_url')
               || '/functions/v1/ai-credit-check',
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'ai_credit_check_secret')
    ),
    body    := '{}'::jsonb
  );
  $job$
);
