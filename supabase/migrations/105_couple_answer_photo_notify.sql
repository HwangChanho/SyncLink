-- ============================================================================
-- 105 — 상대가 답했을 때 · 사진을 올렸을 때 알림 (2026-12-28, docs/plans/2026-12-28-push.md)
--
--   1. couple_answers 에 새 답이 들어오면 상대에게 'couple_answer'(답을 고친 것은 알리지 않는다)
--   2. couple_photos 에 새 사진이 들어오면 상대에게 'couple_photo'(올린 사람마다 10분에 한 번)
--   3. 알림 종류 목록과 바로 보내기 방아쇠에 두 종류를 더한다
-- 답의 글은 알림에 싣지 않는다 — 내가 답하기 전에는 상대 답을 못 본다는 규칙(083)을 알림이 깨지 않게.
-- 🔴 적용 순서: dispatch-notifications 배포 → 이 파일. 반대로 하면 함수가 모르는 종류를 만나 발송이 멈춘다.
-- 시험: supabase/tests/105_couple_answer_photo_notify_test.sql
-- 되돌리기: 파일 맨 아래 주석.
-- ============================================================================
set local lock_timeout = '5s';

-- ── 1. 알림 종류 ───────────────────────────────────────────────────────────────
alter table public.notifications_queue drop constraint if exists notifications_queue_type_check;
alter table public.notifications_queue add constraint notifications_queue_type_check
  check (type = any (array['event_added', 'event_updated', 'event_deleted', 'message_received',
                           'couple_nudge', 'couple_ended', 'couple_drawing', 'couple_location_digest',
                           'couple_join_request', 'couple_join_approved', 'couple_mood', 'couple_draw_call', 'couple_letter',
                           'couple_answer', 'couple_photo']));

drop trigger if exists couple_dispatch_now on public.notifications_queue;
create trigger couple_dispatch_now
  after insert on public.notifications_queue
  for each row when (new.type in ('couple_nudge', 'couple_ended', 'couple_drawing', 'couple_mood', 'couple_draw_call', 'couple_letter',
                                  'couple_answer', 'couple_photo'))
  execute function public.trg_dispatch_couple_now();

-- ── 2. 답 ─────────────────────────────────────────────────────────────────────
/**
 * 새 답 → 상대에게 알린다. 혼자이거나 끊긴 연결이면 넣지 않는다.
 * payload.opened = 상대가 이미 같은 질문에 답해 둘의 답이 지금 열렸나.
 * 답을 고치면 upsert 가 UPDATE 로 가서 이 방아쇠는 돌지 않는다.
 */
create or replace function public.trg_couple_answer_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications_queue (space_id, recipient_user_id, actor_user_id, type, payload)
  select new.space_id, m.user_id, new.user_id, 'couple_answer',
         jsonb_build_object(
           'actor_nickname', coalesce(u.nickname, ''),
           'question_id', new.question_id,
           'opened', exists (select 1 from public.couple_answers a
                              where a.space_id = new.space_id and a.question_id = new.question_id and a.user_id = m.user_id))
    from public.space_members m
    join public.spaces s on s.id = m.space_id and s.couple_ended_at is null
    left join public.users u on u.id = new.user_id
   where m.space_id = new.space_id and m.user_id <> new.user_id;
  return null;
end;
$$;
revoke execute on function public.trg_couple_answer_notify() from public, anon, authenticated;

drop trigger if exists couple_answers_notify on public.couple_answers;
create trigger couple_answers_notify
  after insert on public.couple_answers
  for each row execute function public.trg_couple_answer_notify();

-- ── 3. 사진 ───────────────────────────────────────────────────────────────────
/**
 * 새 사진 → 상대에게 알린다. 여러 장을 한꺼번에 올려도 한 번만 울리게,
 * 같은 사람이 같은 공간에 올린 것은 10분에 한 번만 넣는다.
 */
create or replace function public.trg_couple_photo_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- 여러 장이 동시에 들어와도 한 줄로 세워 10분 판정이 겹치지 않게 한다(거래가 끝나면 풀림)
  perform pg_advisory_xact_lock(hashtextextended('couple_photo:' || new.space_id::text || new.uploaded_by::text, 0));
  if exists (select 1 from public.notifications_queue q
              where q.space_id = new.space_id and q.actor_user_id = new.uploaded_by
                and q.type = 'couple_photo' and q.created_at > now() - interval '10 minutes') then
    return null;
  end if;
  insert into public.notifications_queue (space_id, recipient_user_id, actor_user_id, type, payload)
  select new.space_id, m.user_id, new.uploaded_by, 'couple_photo',
         jsonb_build_object('actor_nickname', coalesce(u.nickname, ''))
    from public.space_members m
    join public.spaces s on s.id = m.space_id and s.couple_ended_at is null
    left join public.users u on u.id = new.uploaded_by
   where m.space_id = new.space_id and m.user_id <> new.uploaded_by;
  return null;
end;
$$;
revoke execute on function public.trg_couple_photo_notify() from public, anon, authenticated;

drop trigger if exists couple_photos_notify on public.couple_photos;
create trigger couple_photos_notify
  after insert on public.couple_photos
  for each row execute function public.trg_couple_photo_notify();

-- ============================================================================
-- 되돌리기
-- drop trigger if exists couple_answers_notify on public.couple_answers;
-- drop trigger if exists couple_photos_notify on public.couple_photos;
-- drop function if exists public.trg_couple_answer_notify(), public.trg_couple_photo_notify();
-- delete from public.notifications_queue where type in ('couple_answer', 'couple_photo');
-- 알림 종류 제약과 couple_dispatch_now 는 104 번 본문으로 다시 만든다.
-- ============================================================================
