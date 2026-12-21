-- 092 손글씨 보내기 (2026-12-21 · 2.0 단계 D-2)
--
-- 표(couple_drawings)와 정책은 083 에 있다. 여기서는
--   1. 그림을 보내면 상대에게 알림(couple_drawing)
--   2. 커플 알림(그림·콕 찌르기·연결 끊김)은 1분 예약을 기다리지 않고 바로 발송
--      + 예약과 즉시 발송이 겹쳐도 한 번만 가도록 «먼저 집은 쪽만 보낸다»(claim_notifications)
--   3. 내보내기 자료(couple_archive)에 그림 추가
-- 적용 순서: 이 파일 → dispatch-notifications 배포(claim_notifications 를 부르고 couple_drawing 문구를 안다).
--   사이에 그림을 보내는 앱이 없어(2.0 미출시) 옛 함수가 모르는 종류를 만날 일은 없다.
-- ============================================================================

-- ── 1. 그림 → 알림 ─────────────────────────────────────────────────────────────
-- 획이 하나도 없거나 배열이 아닌 그림은 받지 않는다(위젯·낙서장이 그대로 그린다)
alter table public.couple_drawings drop constraint if exists couple_drawings_strokes_shape;
alter table public.couple_drawings add constraint couple_drawings_strokes_shape
  check (jsonb_typeof(strokes) = 'array' and jsonb_array_length(strokes) between 1 and 600);
comment on column public.couple_drawings.strokes is
  '획 배열 [{c:색 0~4, w:굵기 0~2, p:[x,y,x,y…]}] — 좌표는 0~1000 정사각형(src/lib/drawing.ts)';
comment on column public.couple_drawings.image_path is '쓰지 않는다 — 위젯도 획으로 직접 그린다(092)';

alter table public.notifications_queue drop constraint if exists notifications_queue_type_check;
alter table public.notifications_queue add constraint notifications_queue_type_check
  check (type = any (array['event_added', 'event_updated', 'event_deleted', 'message_received',
                           'couple_nudge', 'couple_ended', 'couple_drawing']));

/** 그림이 들어오면 상대 한 사람의 알림을 큐에 넣는다. 연달아 보내면 아직 안 간 앞 알림을 새것으로 바꾼다. */
create or replace function public.trg_couple_drawing_notify()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.notifications_queue
   where space_id = new.space_id and actor_user_id = new.sender_id
     and type = 'couple_drawing' and sent_at is null and claimed_at is null;
  insert into public.notifications_queue (space_id, recipient_user_id, actor_user_id, type, payload)
  select new.space_id, m.user_id, new.sender_id, 'couple_drawing',
         jsonb_build_object('actor_nickname', coalesce(u.nickname, ''), 'drawing_id', new.id)
    from public.space_members m
    left join public.users u on u.id = new.sender_id
   where m.space_id = new.space_id and m.user_id <> new.sender_id;
  return null;
end;
$$;
revoke execute on function public.trg_couple_drawing_notify() from public, anon, authenticated;


-- ── 2. 바로 발송 ───────────────────────────────────────────────────────────────
alter table public.notifications_queue add column if not exists claimed_at timestamptz;
comment on column public.notifications_queue.claimed_at is
  '발송 함수가 집어 간 시각 — 2분 안에는 다른 발송이 같은 줄을 집지 않는다(두 번 발송 방지)';

/**
 * 보낼 알림을 집어 간다. 동시에 불려도 같은 줄을 둘이 집지 않는다(skip locked + claimed_at).
 * 함수가 도중에 죽으면 2분 뒤 다시 집힌다.
 *
 * @param p_limit     한 번에 집을 최대 수
 * @param p_max_retry 이만큼 실패한 줄은 버려 둔다
 * @returns 집은 줄들(오래된 것부터)
 */
create or replace function public.claim_notifications(p_limit int, p_max_retry int)
returns setof public.notifications_queue
language sql
volatile
set search_path = ''
as $$
  with picked as (
    select q.id from public.notifications_queue q
     where q.sent_at is null and q.retry_count < p_max_retry
       and (q.claimed_at is null or q.claimed_at < now() - interval '2 minutes')
     order by q.created_at
     limit p_limit
     for update skip locked
  ), marked as (
    update public.notifications_queue q set claimed_at = now()
      from picked where q.id = picked.id
    returning q.*
  )
  select * from marked order by created_at;
$$;
revoke execute on function public.claim_notifications(int, int) from public, anon, authenticated;
grant  execute on function public.claim_notifications(int, int) to service_role;

/** 커플 알림이 들어오면 발송 함수를 바로 부른다(1분 예약과 같은 요청). 부르기에 실패해도 예약이 이어받는다. */
create or replace function public.trg_dispatch_couple_now()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'supabase_url')
           || '/functions/v1/dispatch-notifications',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'dispatch_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 30000);
  return null;
exception when others then
  -- 그림 저장·콕 찌르기 자체가 알림 때문에 실패하면 안 된다
  raise warning 'trg_dispatch_couple_now: %', sqlerrm;
  return null;
end;
$$;
revoke execute on function public.trg_dispatch_couple_now() from public, anon, authenticated;

drop trigger if exists couple_dispatch_now on public.notifications_queue;
create trigger couple_dispatch_now
  after insert on public.notifications_queue
  for each row when (new.type in ('couple_nudge', 'couple_ended', 'couple_drawing'))
  execute function public.trg_dispatch_couple_now();

drop trigger if exists couple_drawings_notify on public.couple_drawings;
create trigger couple_drawings_notify
  after insert on public.couple_drawings
  for each row execute function public.trg_couple_drawing_notify();


-- ── 3. 내보내기 자료에 그림 ────────────────────────────────────────────────────
-- 090 본문 + drawings [{strokes, at, mine}]
create or replace function public.couple_archive(p_space uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_space public.spaces%rowtype;
begin
  if v_uid is null or not public.is_couple_member(p_space) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  select * into v_space from public.spaces s where s.id = p_space;

  return jsonb_build_object(
    'partner', (select u.nickname from public.space_members m join public.users u on u.id = m.user_id
                where m.space_id = p_space and m.user_id <> v_uid limit 1),
    'started_on', v_space.couple_started_on,
    'photos', coalesce((
      select jsonb_agg(jsonb_build_object('path', p.storage_path, 'taken_on', p.taken_on) order by p.taken_on, p.created_at)
      from public.couple_photos p where p.space_id = p_space), '[]'::jsonb),
    'answers', coalesce((
      select jsonb_agg(jsonb_build_object(
               'question', jsonb_build_object('ko', q.body_ko, 'en', q.body_en, 'ja', q.body_ja, 'zh', q.body_zh),
               'mine', a.body,
               'partner', b.body) order by q.id)
      from public.couple_answers a
      join public.couple_questions q on q.id = a.question_id
      left join public.couple_answers b
        on b.space_id = a.space_id and b.question_id = a.question_id and b.user_id <> v_uid
      where a.space_id = p_space and a.user_id = v_uid), '[]'::jsonb),
    'drawings', coalesce((
      select jsonb_agg(jsonb_build_object('strokes', d.strokes, 'at', d.created_at, 'mine', d.sender_id = v_uid) order by d.created_at)
      from public.couple_drawings d where d.space_id = p_space), '[]'::jsonb),
    'events', coalesce((
      select jsonb_agg(jsonb_build_object(
               'title', e.title, 'start_at', e.start_at, 'end_at', e.end_at, 'all_day', e.all_day,
               'location', e.location, 'memo', e.description, 'mine', e.user_id = v_uid) order by e.start_at)
      from public.event_shares es
      join public.events e on e.id = es.event_id
      where es.space_id = p_space
        and (e.user_id = v_uid or v_space.couple_ended_at is null or e.updated_at <= v_space.couple_ended_at)), '[]'::jsonb)
  );
end;
$$;
revoke execute on function public.couple_archive(uuid) from public, anon;
grant  execute on function public.couple_archive(uuid) to authenticated;


-- ============================================================================
-- 되돌리기
-- drop trigger if exists couple_drawings_notify on public.couple_drawings;
-- drop function if exists public.trg_couple_drawing_notify();
-- drop trigger if exists couple_dispatch_now on public.notifications_queue;
-- drop function if exists public.trg_dispatch_couple_now();
-- (dispatch-notifications 를 옛 판으로 되돌린 뒤) drop function if exists public.claim_notifications(int, int);
--   alter table public.notifications_queue drop column if exists claimed_at;
-- couple_archive 는 090 본문으로 다시 만든다.
-- ============================================================================
