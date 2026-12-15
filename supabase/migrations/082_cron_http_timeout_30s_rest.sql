-- Migration 082 — 나머지 cron 네 개의 pg_net 응답 대기 5초 → 30초 (2026-12-15).
--
-- ## 무엇이 문제였나
--
-- 081 과 같은 문제다. `net.http_post` 는 `timeout_milliseconds` 가 없으면 5초만 기다린다.
-- 함수는 `POST 200` 으로 끝나는데 `net._http_response` 에는 `timed_out = true` 가 남아
-- 일일 감시에서 매번 함수 로그와 대조해야 했다(실측은 아래 작업별 주석, 2026-12-08~15 함수 로그).
--
-- ## 바꾸는 것 / 안 바꾸는 것
--
-- - 바꾸는 것: 네 cron 명령에 `timeout_milliseconds := 30000` 한 줄 추가.
--   30초 = 실측 최장(20.7초)보다 길고, 매분 도는 작업의 다음 회차(60초)보다는 짧다.
-- - 안 바꾸는 것: 스케줄 · URL · 인증 헤더(Vault 공유 시크릿) · 본문 · jobid(`cron.alter_job`).
--
-- ## 되돌리기
--
-- 같은 방식의 `cron.alter_job` 으로 `timeout_milliseconds` 줄만 뺀 명령을 다시 넣는다.

do $m$
declare
  v_job_id bigint;  -- 이름으로 찾은 cron jobid (환경마다 번호가 다를 수 있다)
  v_secret text;    -- 가드에서 확인 중인 Vault 시크릿 이름
begin
  -- 가드: Vault 시크릿이 없으면 Authorization 헤더가 NULL 로 사라져 401 이 되므로 여기서 멈춘다.
  foreach v_secret in array array['supabase_url', 'dispatch_secret', 'gcal_sync_secret', 'reactivation_secret', 'weekly_review_secret']
  loop
    if not exists (select 1 from vault.decrypted_secrets where name = v_secret) then
      raise exception 'vault secret "%" 가 없다 — cron 이 빈 헤더를 보내게 된다', v_secret;
    end if;
  end loop;

  -- 1) space-activity-dispatch — 매분 · 24시간 1432회 중 10회가 5초 초과(최장 6.7초)
  select jobid into v_job_id from cron.job where jobname = 'space-activity-dispatch';
  if v_job_id is null then
    raise exception 'cron "space-activity-dispatch" 가 없다 — 고칠 대상이 없으면 조용히 넘어가지 않는다';
  end if;
  perform cron.alter_job(
    job_id  := v_job_id,
    command := $job$
  SELECT net.http_post(
    url := (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'supabase_url')
           || '/functions/v1/dispatch-notifications',
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'Authorization', 'Bearer ' || (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'dispatch_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000   -- 082: 기본 5초는 함수 실행 시간보다 짧을 때가 있다
  );
  $job$
  );

  -- 2) sync-google-calendar-15min — 15분마다 · 평소 1~2초, 12-13 06:15 KST 에 5.9초
  select jobid into v_job_id from cron.job where jobname = 'sync-google-calendar-15min';
  if v_job_id is null then
    raise exception 'cron "sync-google-calendar-15min" 가 없다 — 고칠 대상이 없으면 조용히 넘어가지 않는다';
  end if;
  perform cron.alter_job(
    job_id  := v_job_id,
    command := $job$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'supabase_url')
               || '/functions/v1/sync-google-calendar',
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'gcal_sync_secret')
    ),
    body    := jsonb_build_object('mode', 'cron'),
    timeout_milliseconds := 30000   -- 082: 기본 5초는 함수 실행 시간보다 짧을 때가 있다
  );
  $job$
  );

  -- 3) reactivation-push-daily — 매일 18:00 KST · 7일 중 6일 5초 초과(최장 20.7초)
  select jobid into v_job_id from cron.job where jobname = 'reactivation-push-daily';
  if v_job_id is null then
    raise exception 'cron "reactivation-push-daily" 가 없다 — 고칠 대상이 없으면 조용히 넘어가지 않는다';
  end if;
  perform cron.alter_job(
    job_id  := v_job_id,
    command := $job$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'supabase_url')
               || '/functions/v1/reactivation-push',
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'reactivation_secret')
    ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 30000   -- 082: 기본 5초는 함수 실행 시간보다 짧을 때가 있다
  );
  $job$
  );

  -- 4) auto-weekly-review — 일요일 21:00 KST · 12-13 실행 12.7초
  select jobid into v_job_id from cron.job where jobname = 'auto-weekly-review';
  if v_job_id is null then
    raise exception 'cron "auto-weekly-review" 가 없다 — 고칠 대상이 없으면 조용히 넘어가지 않는다';
  end if;
  perform cron.alter_job(
    job_id  := v_job_id,
    command := $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'supabase_url')
           || '/functions/v1/weekly-review-batch',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'weekly_review_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000   -- 082: 기본 5초는 함수 실행 시간보다 짧을 때가 있다
  );
  $job$
  );
end
$m$;
