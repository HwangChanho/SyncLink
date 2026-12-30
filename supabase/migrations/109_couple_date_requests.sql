-- ============================================================================
-- 109 — 약속 잡기 (2026-12-30, docs/plans/2026-12-30-date-request.md)
--
--   1. couple_date_requests : 약속 요청. 앱은 직접 읽고 쓰지 못한다(아래 함수로만)
--   2. couple_date_requests_list · send_ · answer_ · cancel_ · clear_couple_date_request
--   3. 알림 종류 'couple_date_request'(요청) · 'couple_date_answer'(답)
-- 🔴 적용 순서: dispatch-notifications 배포 → 이 파일. 반대로 하면 함수가 모르는 종류를 만나 발송이 멈춘다.
-- 시험: supabase/tests/109_couple_date_requests_test.sql
-- 되돌리기: 파일 맨 아래 주석.
-- ============================================================================
set local lock_timeout = '5s';

-- ── 1. 약속 요청 ───────────────────────────────────────────────────────────────
create table if not exists public.couple_date_requests (
  id          uuid primary key default gen_random_uuid(),
  space_id    uuid not null references public.spaces(id) on delete cascade,
  sender_id   uuid not null references public.users(id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 200),
  day         date not null,          -- 보낸 사람이 고른 달력 날짜(알림 글에 쓴다)
  start_at    timestamptz not null,
  end_at      timestamptz not null,
  all_day     boolean not null default true,
  status      text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  reason      text check (char_length(reason) between 1 and 200),  -- 안 되는 이유(안 적었으면 null)
  event_id    uuid references public.events(id) on delete set null, -- 수락해서 생긴 일정
  created_at  timestamptz not null default now(),
  check (end_at >= start_at)
);
comment on table public.couple_date_requests is '약속 요청 — 서버 함수만 읽고 쓴다. 보낸 사람이 답을 확인하면 지운다.';
create index if not exists couple_date_requests_space_idx on public.couple_date_requests (space_id, end_at);
create index if not exists couple_date_requests_sender_idx on public.couple_date_requests (sender_id);
create index if not exists couple_date_requests_event_idx on public.couple_date_requests (event_id) where event_id is not null;

-- 정책을 만들지 않는다 = 앱은 못 읽는다
alter table public.couple_date_requests enable row level security;
revoke all on table public.couple_date_requests from public, anon, authenticated;


-- ── 2. 알림 종류 ───────────────────────────────────────────────────────────────
alter table public.notifications_queue drop constraint if exists notifications_queue_type_check;
alter table public.notifications_queue add constraint notifications_queue_type_check
  check (type in ('event_added', 'event_updated', 'event_deleted', 'message_received', 'couple_nudge', 'couple_ended',
                  'couple_drawing', 'couple_location_digest', 'couple_join_request', 'couple_join_approved', 'couple_mood',
                  'couple_draw_call', 'couple_letter', 'couple_answer', 'couple_photo',
                  'couple_date_request', 'couple_date_answer'));

drop trigger if exists couple_dispatch_now on public.notifications_queue;
create trigger couple_dispatch_now
  after insert on public.notifications_queue
  for each row
  when (new.type in ('couple_nudge', 'couple_ended', 'couple_drawing', 'couple_mood', 'couple_draw_call', 'couple_letter',
                     'couple_answer', 'couple_photo', 'couple_date_request', 'couple_date_answer'))
  execute function public.trg_dispatch_couple_now();


-- ── 3. 읽기 · 보내기 · 답하기 · 거두기 ─────────────────────────────────────────
/**
 * 아직 볼 것이 남은 요청 — 답을 기다리는 것(둘 다) + 내가 보내서 답이 온 것. 날이 지난 것은 뺀다.
 *
 * @param p_space 커플 공간 id
 * @raises not_member(42501) — 구성원이 아니거나 끊긴 연결
 */
drop function if exists public.couple_date_requests_list(uuid); -- 돌려주는 칸이 바뀌면 덮어쓸 수 없다
create or replace function public.couple_date_requests_list(p_space uuid)
returns table (id uuid, mine boolean, title text, day date, start_at timestamptz, end_at timestamptz, all_day boolean, status text, reason text, event_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not public.is_active_couple_member(p_space) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  return query
  select r.id, r.sender_id = v_uid, r.title, r.day, r.start_at, r.end_at, r.all_day, r.status, r.reason, r.event_id
    from public.couple_date_requests r
   where r.space_id = p_space and r.end_at > now()
     and (r.status = 'pending' or r.sender_id = v_uid)
   order by r.start_at, r.created_at;
end;
$$;

/**
 * 약속을 청한다. 상대에게 알림이 간다.
 *
 * @param p_day 고른 날(보낸 사람 달력). p_start_at 이 세계 어느 시간대에서든 그날이어야 한다
 * @raises not_member(42501) · no_partner · bad_date · limit(하루 20건)
 */
create or replace function public.send_couple_date_request(
  p_space uuid, p_title text, p_day date, p_start_at timestamptz, p_end_at timestamptz, p_all_day boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_partner uuid;
begin
  if v_uid is null or not public.is_active_couple_member(p_space) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  select m.user_id into v_partner from public.space_members m where m.space_id = p_space and m.user_id <> v_uid limit 1;
  if v_partner is null then
    raise exception 'no_partner' using errcode = 'P0001';
  end if;
  -- 그날 0시~24시(시간대 UTC-12~+14) · 지난 때나 5년 뒤가 아닌지 · 길이는 일정 화면과 같은 60일까지
  if p_day is null or p_start_at is null or p_end_at is null or p_all_day is null
     or p_start_at not between timezone('UTC', p_day::timestamp) - interval '14 hours'
                           and timezone('UTC', p_day::timestamp) + interval '36 hours'
     or p_end_at < p_start_at or p_end_at > p_start_at + interval '60 days'
     or p_end_at <= now() or p_start_at > now() + interval '5 years' then
    raise exception 'bad_date' using errcode = 'P0001';
  end if;
  -- 두 기기에서 한꺼번에 보내도 하루 상한을 넘지 않는다. 거두면 줄이 지워지므로 알림 수로 센다
  perform pg_advisory_xact_lock(hashtextextended('couple_date_request:' || v_uid::text, 0));
  if (select count(*) from public.notifications_queue q
       where q.actor_user_id = v_uid and q.type = 'couple_date_request' and q.created_at > now() - interval '1 day') >= 20 then
    raise exception 'limit' using errcode = 'P0001';
  end if;

  -- 날이 지나 아무도 안 보는 내 요청은 이때 치운다
  delete from public.couple_date_requests r where r.sender_id = v_uid and r.end_at <= now();

  insert into public.couple_date_requests (space_id, sender_id, title, day, start_at, end_at, all_day)
  values (p_space, v_uid, btrim(p_title, E' \t\r\n'), p_day, p_start_at, p_end_at, p_all_day);

  insert into public.notifications_queue (space_id, recipient_user_id, actor_user_id, type, payload)
  select p_space, v_partner, v_uid, 'couple_date_request',
         jsonb_build_object('actor_nickname', coalesce(u.nickname, ''), 'title', btrim(p_title, E' \t\r\n'), 'day', p_day)
    from public.users u where u.id = v_uid;
end;
$$;

/**
 * 받은 요청에 답한다. 좋다고 하면 둘의 일정이 된다(넣은 사람 = 청한 사람).
 *
 * @param p_ok     true = 좋아요
 * @param p_reason 안 되는 이유(비워도 된다). 좋다고 할 때는 쓰지 않는다
 * @returns 생긴 일정 id. 안 된다고 했으면 null
 * @raises gone — 그사이 거뒀거나, 이미 답했거나, 날이 지났거나, 내가 답할 요청이 아니다
 */
create or replace function public.answer_couple_date_request(p_id uuid, p_ok boolean, p_reason text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_req    public.couple_date_requests%rowtype;
  v_event  uuid;
  v_reason text := nullif(btrim(coalesce(p_reason, ''), E' \t\r\n'), '');
begin
  -- 줄을 잠근다 — 두 번 눌러도, 상대가 같은 때 거둬도 일정은 하나만 생긴다
  select * into v_req from public.couple_date_requests r where r.id = p_id for update;
  if v_uid is null or p_ok is null or not found or v_req.sender_id = v_uid or v_req.status <> 'pending' or v_req.end_at <= now()
     or not public.is_active_couple_member(v_req.space_id) then
    raise exception 'gone' using errcode = 'P0001';
  end if;

  if p_ok then
    insert into public.events (user_id, title, start_at, end_at, all_day)
    values (v_req.sender_id, v_req.title, v_req.start_at, v_req.end_at, v_req.all_day)
    returning id into v_event;
    insert into public.event_shares (event_id, space_id) values (v_event, v_req.space_id);
    -- 공유 방아쇠가 넣는 «일정을 추가했어요»는 방금 좋다고 한 나에게 가는 것이라 뺀다
    delete from public.notifications_queue q where q.event_id = v_event and q.type = 'event_added';
    -- 둘 다 각자 정해 둔 기본 알림을 받는다(기기 예약은 앱이 앞으로 올 때 맞춘다)
    insert into public.event_reminders (event_id, user_id, minutes_before)
    select v_event, u.id, x.m
      from public.users u, unnest(coalesce(u.default_reminder_minutes, '{10}'::int[])) as x(m)
     where u.id in (v_uid, v_req.sender_id);
  end if;

  update public.couple_date_requests r
     set status = case when p_ok then 'accepted' else 'declined' end,
         reason = case when p_ok then null else v_reason end,
         event_id = v_event
   where r.id = p_id;

  -- 이유는 알림에 싣지 않는다(잠금화면에 보인다) — 있다는 것만 알린다
  insert into public.notifications_queue (space_id, recipient_user_id, actor_user_id, event_id, type, payload)
  select v_req.space_id, v_req.sender_id, v_uid, v_event, 'couple_date_answer',
         jsonb_build_object('actor_nickname', coalesce(u.nickname, ''), 'title', v_req.title, 'day', v_req.day,
                            'ok', p_ok, 'has_reason', not p_ok and v_reason is not null)
    from public.users u where u.id = v_uid;
  return v_event;
end;
$$;

/** 답이 오기 전에 내 요청을 거둔다. @returns 거뒀으면 true, 그사이 답이 왔거나 없으면 false */
create or replace function public.cancel_couple_date_request(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.couple_date_requests r
   where r.id = p_id and r.sender_id = (select auth.uid()) and r.status = 'pending';
  return found;
end;
$$;

/** 내 요청에 온 답을 확인했다 — 더 볼 것이 없어 지운다(좋다고 한 약속은 일정으로 남아 있다) */
create or replace function public.clear_couple_date_request(p_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.couple_date_requests r
   where r.id = p_id and r.sender_id = (select auth.uid()) and r.status <> 'pending';
$$;

revoke all on function public.couple_date_requests_list(uuid) from public, anon;
revoke all on function public.send_couple_date_request(uuid, text, date, timestamptz, timestamptz, boolean) from public, anon;
revoke all on function public.answer_couple_date_request(uuid, boolean, text) from public, anon;
revoke all on function public.cancel_couple_date_request(uuid) from public, anon;
revoke all on function public.clear_couple_date_request(uuid) from public, anon;
grant execute on function public.couple_date_requests_list(uuid) to authenticated;
grant execute on function public.send_couple_date_request(uuid, text, date, timestamptz, timestamptz, boolean) to authenticated;
grant execute on function public.answer_couple_date_request(uuid, boolean, text) to authenticated;
grant execute on function public.cancel_couple_date_request(uuid) to authenticated;
grant execute on function public.clear_couple_date_request(uuid) to authenticated;

-- ============================================================================
-- 되돌리기
-- drop function if exists public.couple_date_requests_list(uuid), public.send_couple_date_request(uuid, text, date, timestamptz, timestamptz, boolean),
--   public.answer_couple_date_request(uuid, boolean, text), public.cancel_couple_date_request(uuid), public.clear_couple_date_request(uuid);
-- drop table if exists public.couple_date_requests;
-- delete from public.notifications_queue where type in ('couple_date_request', 'couple_date_answer');
-- 알림 종류·즉시 발송 방아쇠는 105 본문으로 다시 만든다.
-- ============================================================================
