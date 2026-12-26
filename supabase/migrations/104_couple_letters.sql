-- ============================================================================
-- 104 — 나중에 열리는 편지 (2026-12-26, docs/plans/2026-12-26-letters.md)
--
--   1. couple_letters : 편지. 앱은 직접 읽고 쓰지 못한다(아래 함수로만) — 안 열린 글이 새지 않게
--   2. couple_letters_list · send_couple_letter · open_couple_letter · delete_couple_letter
--   3. 알림 종류 'couple_letter' · 열리는 날 알림(매시 7분)
--   4. 공간 합치기(097)·내보내기(092)에 편지를 더한다 — 나머지 본문은 그대로
-- 🔴 적용 순서: dispatch-notifications 배포 → 이 파일. 반대로 하면 함수가 모르는 종류를 만나 발송이 멈춘다.
-- 시험: supabase/tests/104_couple_letters_test.sql
-- 되돌리기: 파일 맨 아래 주석.
-- ============================================================================
set local lock_timeout = '5s';

-- ── 1. 편지 ────────────────────────────────────────────────────────────────────
create table if not exists public.couple_letters (
  id          uuid primary key default gen_random_uuid(),
  space_id    uuid not null references public.spaces(id) on delete cascade,
  sender_id   uuid not null references public.users(id) on delete cascade,
  body        text not null check (char_length(body) between 1 and 2000),
  open_on     date not null,          -- 화면에 보이는 날짜(보낸 사람이 고른 달력 날짜)
  open_at     timestamptz not null,   -- 실제로 열리는 시각 = 보낸 사람 휴대폰의 그날 0시
  created_at  timestamptz not null default now(),
  opened_at   timestamptz,            -- 상대가 처음 연 시각
  notified_at timestamptz             -- 열리는 날 알림을 넣은 시각(바로 열리는 편지는 보낼 때 채운다)
);
comment on table public.couple_letters is '나중에 열리는 편지 — 서버 함수만 읽고 쓴다. 열리는 시각 전에는 상대에게 글을 주지 않는다.';
create index if not exists couple_letters_space_idx on public.couple_letters (space_id, created_at desc);
create index if not exists couple_letters_sender_idx on public.couple_letters (sender_id, created_at);
create index if not exists couple_letters_due_idx on public.couple_letters (open_at) where notified_at is null and opened_at is null;

-- 정책을 만들지 않는다 = 앱은 못 읽는다
alter table public.couple_letters enable row level security;
revoke all on table public.couple_letters from public, anon, authenticated;


-- ── 2. 읽기 · 쓰기 ─────────────────────────────────────────────────────────────
/**
 * 편지 목록(새것부터). 상대가 쓴 편지의 글은 내가 연 뒤에만 준다.
 *
 * @param p_space 커플 공간 id
 * @raises not_member(42501) — 구성원이 아니거나 끊긴 연결
 */
create or replace function public.couple_letters_list(p_space uuid)
returns table (id uuid, mine boolean, body text, open_on date, open_at timestamptz, created_at timestamptz, opened_at timestamptz)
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
  select l.id, l.sender_id = v_uid,
         case when l.sender_id = v_uid or l.opened_at is not null then l.body end,
         l.open_on, l.open_at, l.created_at, l.opened_at
    from public.couple_letters l
   where l.space_id = p_space
   order by l.created_at desc
   limit 500;
end;
$$;

/**
 * 편지를 보낸다. 상대가 아직 없으면 알림 없이 저장만 한다(연결되면 보인다).
 *
 * @param p_space   커플 공간 id
 * @param p_body    글 1~2000자(앞뒤 빈칸은 다듬는다)
 * @param p_open_on 열리는 날(보낸 사람 달력)
 * @param p_open_at 그날 0시(보낸 사람 휴대폰 시간). 이미 지났으면 바로 열리는 편지다
 * @raises not_member(42501) · bad_date(P0001) · limit(P0001, 하루 20통) · check_violation(글 길이)
 */
create or replace function public.send_couple_letter(p_space uuid, p_body text, p_open_on date, p_open_at timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not public.is_active_couple_member(p_space) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  -- 시각이 그 날짜의 0시인지(세계 시간대 UTC-12~+14 안) · 지난 날이나 10년 뒤가 아닌지
  if p_open_on is null or p_open_at is null
     or p_open_at not between timezone('UTC', p_open_on::timestamp) - interval '14 hours'
                          and timezone('UTC', p_open_on::timestamp) + interval '12 hours'
     or p_open_at < now() - interval '2 days' or p_open_at > now() + interval '10 years' then
    raise exception 'bad_date' using errcode = 'P0001';
  end if;
  -- 두 기기에서 한꺼번에 보내도 하루 상한을 넘지 않는다
  perform pg_advisory_xact_lock(hashtextextended('couple_letter:' || v_uid::text, 0));
  -- 보내고 지우기를 되풀이해 알림을 끝없이 보내지 못하게 알림 수도 함께 센다
  if (select count(*) from public.couple_letters l where l.sender_id = v_uid and l.created_at > now() - interval '1 day') >= 20
     or (select count(*) from public.notifications_queue q
          where q.actor_user_id = v_uid and q.type = 'couple_letter' and q.created_at > now() - interval '1 day') >= 20 then
    raise exception 'limit' using errcode = 'P0001';
  end if;

  insert into public.couple_letters (space_id, sender_id, body, open_on, open_at, notified_at)
  values (p_space, v_uid, btrim(p_body, E' \t\r\n'), p_open_on, p_open_at, case when p_open_at <= now() then now() end);

  insert into public.notifications_queue (space_id, recipient_user_id, actor_user_id, type, payload)
  select p_space, m.user_id, v_uid, 'couple_letter',
         jsonb_build_object('actor_nickname', coalesce(u.nickname, ''))
         -- 아직 봉해진 편지면 열리는 날을 함께 알린다. 날짜가 없으면 «지금 열 수 있다»는 뜻
         || case when p_open_at > now() then jsonb_build_object('open_on', p_open_on) else '{}'::jsonb end
    from public.space_members m
    left join public.users u on u.id = v_uid
   where m.space_id = p_space and m.user_id <> v_uid;
end;
$$;

/**
 * 상대가 쓴 편지를 연다. 처음 연 시각을 남기고 글을 준다.
 *
 * @returns 글. 아직 열 수 없거나 없는 편지(내 편지·지워진 편지 포함)면 null
 */
create or replace function public.open_couple_letter(p_id uuid)
returns text
language sql
volatile
security definer
set search_path = ''
as $$
  update public.couple_letters l
     set opened_at = coalesce(l.opened_at, now())
   where l.id = p_id and l.sender_id <> (select auth.uid()) and l.open_at <= now()
     and public.is_active_couple_member(l.space_id)
  returning l.body;
$$;

/** 내가 쓴 편지를 지운다(남의 편지면 아무 일도 없다) */
create or replace function public.delete_couple_letter(p_id uuid)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  delete from public.couple_letters l
   where l.id = p_id and l.sender_id = (select auth.uid()) and public.is_active_couple_member(l.space_id);
$$;

revoke execute on function public.couple_letters_list(uuid), public.send_couple_letter(uuid, text, date, timestamptz),
  public.open_couple_letter(uuid), public.delete_couple_letter(uuid) from public, anon;
grant  execute on function public.couple_letters_list(uuid), public.send_couple_letter(uuid, text, date, timestamptz),
  public.open_couple_letter(uuid), public.delete_couple_letter(uuid) to authenticated;


-- ── 3. 알림 ────────────────────────────────────────────────────────────────────
alter table public.notifications_queue drop constraint if exists notifications_queue_type_check;
alter table public.notifications_queue add constraint notifications_queue_type_check
  check (type = any (array['event_added', 'event_updated', 'event_deleted', 'message_received',
                           'couple_nudge', 'couple_ended', 'couple_drawing', 'couple_location_digest',
                           'couple_join_request', 'couple_join_approved', 'couple_mood', 'couple_draw_call', 'couple_letter']));

drop trigger if exists couple_dispatch_now on public.notifications_queue;
create trigger couple_dispatch_now
  after insert on public.notifications_queue
  for each row when (new.type in ('couple_nudge', 'couple_ended', 'couple_drawing', 'couple_mood', 'couple_draw_call', 'couple_letter'))
  execute function public.trg_dispatch_couple_now();

/**
 * 오늘 열린 편지를 받는 사람에게 알린다. 0시에 깨우지 않게 9시간 뒤(오전 9시)부터 보낸다.
 * 이미 열었거나, 상대가 없거나, 끊긴 연결이면 보내지 않는다. 이틀이 지난 것은 뒤늦게 보내지 않는다.
 * @returns 넣은 알림 수
 */
create or replace function public.notify_opened_letters()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  with due as (
    update public.couple_letters l
       set notified_at = now()
      from public.spaces s
     where s.id = l.space_id and s.couple_ended_at is null
       and l.notified_at is null and l.opened_at is null
       and l.open_at between now() - interval '2 days' and now() - interval '9 hours'
       and exists (select 1 from public.space_members m where m.space_id = l.space_id and m.user_id <> l.sender_id)
    returning l.space_id, l.sender_id
  )
  insert into public.notifications_queue (space_id, recipient_user_id, actor_user_id, type, payload)
  -- 같은 날 여러 통이 열려도 알림은 하나
  select distinct d.space_id, m.user_id, d.sender_id, 'couple_letter', jsonb_build_object('actor_nickname', coalesce(u.nickname, ''))
    from due d
    join public.space_members m on m.space_id = d.space_id and m.user_id <> d.sender_id
    left join public.users u on u.id = d.sender_id;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke execute on function public.notify_opened_letters() from public, anon, authenticated;

select cron.schedule('notify-opened-letters', '7 * * * *', 'select public.notify_opened_letters();');


-- ── 4. 공간 합치기 · 내보내기 ──────────────────────────────────────────────────
/** 두 기록 합치기(097) — 편지를 더했다 */
create or replace function public._move_couple_records(p_from uuid, p_to uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
as $$
begin
  delete from public.couple_answers f
  using public.couple_answers t
  where f.space_id = p_from and t.space_id = p_to
    and t.user_id = f.user_id and t.question_id = f.question_id;
  update public.couple_answers   set space_id = p_to where space_id = p_from;
  update public.anniversaries    set space_id = p_to where space_id = p_from;
  -- 혼자 써 둔 편지도 따라간다(104)
  update public.couple_letters   set space_id = p_to where space_id = p_from;
  -- 위치는 옮기지 않는다 — 동의는 «그 상대에게»만 한 것이다(097)
  delete from public.couple_locations where space_id = p_from;

  delete from public.event_shares f
  using public.event_shares t
  where f.space_id = p_from and t.space_id = p_to and t.event_id = f.event_id;
  update public.event_shares set space_id = p_to where space_id = p_from;
  update public.todos        set space_id = p_to where space_id = p_from;

  if exists (select 1 from public.couple_photos    t where t.space_id = p_from)
     or exists (select 1 from public.couple_drawings t where t.space_id = p_from)
     or exists (select 1 from public.space_messages  t where t.space_id = p_from)
     or exists (select 1 from public.space_polls     t where t.space_id = p_from) then
    update public.spaces s
    set couple_ended_at = now(),
        couple_ended_by = (select m.user_id from public.space_members m where m.space_id = p_from limit 1)
    where s.id = p_from;
  else
    delete from public.spaces where id = p_from;
  end if;
end;
$$;

/** 내보내기 자료(092) — 편지를 더했다 */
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
    -- 아직 안 열린 상대 편지는 뺀다 — 내보내기로 봉투를 미리 열 수 없게(104).
    -- 끊은 사이는 끊을 때 이미 열려 있던 것까지만 — 봉해 둔 글이 헤어진 뒤에 전해지지 않게
    'letters', coalesce((
      select jsonb_agg(jsonb_build_object('body', l.body, 'open_on', l.open_on, 'mine', l.sender_id = v_uid) order by l.open_at, l.created_at)
      from public.couple_letters l where l.space_id = p_space and (l.sender_id = v_uid or l.open_at <= coalesce(v_space.couple_ended_at, now()))), '[]'::jsonb),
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


-- ============================================================================
-- 되돌리기
-- select cron.unschedule('notify-opened-letters');
-- _move_couple_records 는 097, couple_archive 는 092 본문으로 다시 만든다(편지 표를 지우기 전에).
-- drop function if exists public.notify_opened_letters(), public.couple_letters_list(uuid),
--   public.send_couple_letter(uuid, text, date, timestamptz), public.open_couple_letter(uuid), public.delete_couple_letter(uuid);
-- drop table if exists public.couple_letters;
-- delete from public.notifications_queue where type = 'couple_letter';
-- 알림 종류 제약과 couple_dispatch_now 는 103 번 본문으로 다시 만든다.
-- ============================================================================
