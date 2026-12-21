-- ============================================================================
-- 091 연결 끊긴 지 90일 지난 커플 기록 삭제 — 매일 예약 (2026-12-21)
--
-- 하는 일: Edge Function purge-ended-couples 를 하루 한 번(18:30 UTC = 새벽 3:30 KST) 부른다.
-- 🔴 함수를 먼저 배포한 뒤 적용할 것(없으면 매일 404).
-- 인증: dispatch-notifications 와 같은 Vault 시크릿(dispatch_secret) — 둘 다 이 DB 만 부르는 함수라 함께 쓴다.
-- 되돌리기: select cron.unschedule('purge-ended-couples-daily');
-- ============================================================================
select cron.schedule('purge-ended-couples-daily', '30 18 * * *', $job$
  select net.http_post(
    url     := (select decrypted_secret from vault.decrypted_secrets where name = 'supabase_url')
               || '/functions/v1/purge-ended-couples',
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'dispatch_secret')
    ),
    body    := '{}'::jsonb,
    timeout_milliseconds := 30000
  );
$job$);
