-- Migration 081 — 08:00 cron 두 개의 pg_net 응답 대기 5초 → 30초 (2026-11-30).
--
-- ## 무엇이 문제였나
--
-- `net.http_post` 는 `timeout_milliseconds` 를 안 주면 **5초**만 기다린다.
-- 그런데 매일 23:00 UTC(= KST 08:00)에 도는 두 함수는 그보다 오래 걸린다
-- (2026-11-30 함수 로그 실측: ai-credit-check 약 6.9초 · smart-reminder 약 8.2초).
-- → 함수는 `POST 200` 으로 정상 종료했는데 `net._http_response` 에는
--   `timed_out = true` 가 매일 2건 남았다(smart-reminder 는 11-28·29·30 사흘 연속).
-- 이 거짓 경보가 일일 감시 기준(«타임아웃 2건 이상»)에 매일 걸려
-- 진짜 고장을 묻히게 만든다. 그래서 기다리는 시간만 늘린다.
--
-- ## 바꾸는 것 / 안 바꾸는 것
--
-- - 바꾸는 것: 두 cron 명령에 `timeout_milliseconds := 30000` 한 줄 추가.
--   30초 = 실측 최장(8.2초)의 3배 이상 여유 — 회원 수가 늘어 smart-reminder 가
--   길어져도 당분간 넉넉하다.
-- - 안 바꾸는 것: 스케줄(0 23 * * *) · URL · 인증 헤더(Vault 공유 시크릿) · 본문.
--   인증 방식은 080(ai-credit-check)·smart-reminder 기존 명령과 글자 그대로 같다.
-- - `cron.alter_job` 으로 **명령만** 바꾼다 → jobid 가 그대로 남는다
--   (080 처럼 unschedule→schedule 하면 jobid 가 바뀌어 감시 쿼리가 어긋난다).
--
-- ⓘ 응답을 더 오래 기다려도 함수 동작은 같다 — pg_net 이 결과를
--   `net._http_response` 에 적느냐(성공) / 포기하느냐(timed_out)의 차이뿐이다.

do $m$
declare
  v_job_id bigint;  -- 이름으로 찾은 cron jobid (환경마다 번호가 다를 수 있어 이름으로 찾는다)
begin
  -- ─────────────────────────────────────────────────────────────────────
  -- 가드: 두 cron 이 쓰는 Vault 시크릿이 없으면 큰 소리로 실패한다.
  -- (없는 시크릿 = NULL → Authorization 헤더 증발 → 401. 060 의 결함과 같은 모양)
  -- ─────────────────────────────────────────────────────────────────────
  if not exists (select 1 from vault.decrypted_secrets where name = 'smart_reminder_secret') then
    raise exception 'vault secret "smart_reminder_secret" 가 없다 — smart-reminder cron 이 빈 헤더를 보내게 된다';
  end if;
  if not exists (select 1 from vault.decrypted_secrets where name = 'ai_credit_check_secret') then
    raise exception 'vault secret "ai_credit_check_secret" 가 없다 — 080 을 먼저 적용할 것';
  end if;

  -- ─────────────────────────────────────────────────────────────────────
  -- 1) smart-reminder-daily — 명령만 교체(timeout 추가), 스케줄·jobid 유지
  -- ─────────────────────────────────────────────────────────────────────
  select jobid into v_job_id from cron.job where jobname = 'smart-reminder-daily';
  if v_job_id is null then
    raise exception 'cron "smart-reminder-daily" 가 없다 — 고칠 대상이 없으면 조용히 넘어가지 않는다';
  end if;

  perform cron.alter_job(
    job_id  := v_job_id,
    command := $job$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'supabase_url')
               || '/functions/v1/smart-reminder',
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'smart_reminder_secret')
    ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 30000   -- 081: 기본 5초는 함수 실행(약 8초)보다 짧다
  );
  $job$
  );

  -- ─────────────────────────────────────────────────────────────────────
  -- 2) ai-credit-check-daily — 080 명령 + timeout 한 줄
  -- ─────────────────────────────────────────────────────────────────────
  select jobid into v_job_id from cron.job where jobname = 'ai-credit-check-daily';
  if v_job_id is null then
    raise exception 'cron "ai-credit-check-daily" 가 없다 — 080 을 먼저 적용할 것';
  end if;

  perform cron.alter_job(
    job_id  := v_job_id,
    command := $job$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'supabase_url')
               || '/functions/v1/ai-credit-check',
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'ai_credit_check_secret')
    ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 30000   -- 081: 기본 5초는 함수 실행(약 7초, Anthropic 왕복)보다 짧다
  );
  $job$
  );
end
$m$;
