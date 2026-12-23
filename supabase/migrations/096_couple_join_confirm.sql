-- ============================================================================
-- 096 초대 보호(확인해야 연결 + 24시간 만료) · 사귄 날 함께 고치기 · 가입 이름 (2026-12-23 LEAD 결정)
--
-- 결정: 초대 링크를 다른 사람이 받아도 연결되지 않게 — 받은 사람이 «수락»하면 부른 사람에게 «○○님이 맞나요?»가 뜨고,
--       «맞아요»를 눌러야 연결된다. 초대는 24시간 뒤 만료되고, 만료 뒤 다시 부르면 코드가 바뀐다.
-- 하는 일
--   1) couple_join_requests      : 확인을 기다리는 요청(사람마다 하나)
--   2) preview_couple_invite     : 상태에 requested(확인 기다리는 중) 추가
--   3) accept_couple_invite      : 뜻을 «합류» → «확인 요청»으로 바꾼다. 이름·인자·반환(공간 id)은 그대로라
--                                  고치기 전 2.0.0 앱으로도 확인을 건너뛸 수 없다.
--   4) answer_couple_join        : 부른 사람의 답. 맞아요 = 090 의 합류(옛 공간 되살림·혼자 공간 합치기) · 아니에요 = 코드 바꾸기
--   5) my_couple_join_requests   : 부른 사람에게 온 요청 목록 · cancel_couple_join: 받은 사람이 그만두기
--   6) issue_couple_invite       : «부르기» 때 초대를 24시간 연다
--   7) join_space_by_invite_code : 1.x 합류 함수로 커플 공간에 들어오는 길을 막는다
--   8) set_couple_started_on     : 초대받은 쪽도 사귄 날을 고친다(spaces 정책은 owner 만 허용해 조용히 0줄이었다)
--   9) handle_new_user           : 구글 등 로그인 제공자가 준 이름을 쓴다(전에는 이메일 앞부분)
-- 🔴 먼저 dispatch-notifications 를 배포할 것 — 옛 함수는 새 알림 종류를 몰라 그 줄에서 전체 알림이 멈춘다.
-- 084·090 시험의 «수락하면 바로 합류» 항목은 이 파일부터 맞지 않는다 → supabase/tests/096_couple_join_confirm_test.sql
-- 되돌리기: 맨 아래 주석.
-- ============================================================================


-- ── 1. 확인을 기다리는 요청 ─────────────────────────────────────────────────────
create table if not exists public.couple_join_requests (
  user_id    uuid primary key references public.users(id) on delete cascade,  -- 받은 사람. 한 번에 한 곳에만 요청한다
  space_id   uuid not null references public.spaces(id) on delete cascade,
  color      text not null,                                                   -- 연결될 때 쓸 구성원 색(앱이 계산)
  created_at timestamptz not null default now()
);
create index if not exists couple_join_requests_space_idx on public.couple_join_requests (space_id);
comment on table public.couple_join_requests is '커플 초대를 수락하고 부른 사람의 확인을 기다리는 요청(096). 서버 함수로만 읽고 쓴다.';
-- 정책을 두지 않는다 — 아래 SECURITY DEFINER 함수만 만진다
alter table public.couple_join_requests enable row level security;
revoke all on public.couple_join_requests from public, anon, authenticated;

alter table public.notifications_queue drop constraint if exists notifications_queue_type_check;
alter table public.notifications_queue add constraint notifications_queue_type_check
  check (type = any (array['event_added', 'event_updated', 'event_deleted', 'message_received',
                           'couple_nudge', 'couple_ended', 'couple_drawing', 'couple_location_digest',
                           'couple_join_request', 'couple_join_approved']));


-- ── 2. 공통 조각(내부 전용) ─────────────────────────────────────────────────────
/** 지금 다른 사람과 연결되어 있나(둘이 찬, 끊기지 않은 커플 공간이 있나). */
create or replace function public._is_coupled(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.space_members me
    join public.spaces s on s.id = me.space_id and s.type = 'couple' and s.couple_ended_at is null
    where me.user_id = p_user
      and (select count(*) from public.space_members x where x.space_id = s.id) >= 2
  );
$$;

/** 새 초대 코드(대문자·숫자 6자, spaces.invite_code_format). 이미 있는 코드와 겹치면 다시 뽑는다. */
create or replace function public._new_invite_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_code text;
begin
  loop
    v_code := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    exit when not exists (select 1 from public.spaces s where s.invite_code = v_code);
  end loop;
  return v_code;
end;
$$;

/** 상대를 기다리는(혼자인) 내 커플 공간 — 없으면 null. 여러 개면 앱(getMyCouple)과 같이 가장 최근 것. */
create or replace function public._my_waiting_couple(p_user uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select s.id
  from public.space_members me
  join public.spaces s on s.id = me.space_id and s.type = 'couple' and s.couple_ended_at is null
  where me.user_id = p_user
    and (select count(*) from public.space_members x where x.space_id = s.id) = 1
  order by s.created_at desc
  limit 1;
$$;

revoke all on function public._is_coupled(uuid), public._new_invite_code(), public._my_waiting_couple(uuid)
  from public, anon, authenticated;


-- ── 3. 초대 미리보기 — requested 추가 ──────────────────────────────────────────
/**
 * 084 와 같고 상태가 하나 늘었다: requested = 내가 이미 수락했고 부른 사람의 확인을 기다리는 중.
 * 만료 검사보다 앞선다 — 기다리는 동안 초대가 만료돼도 요청은 살아 있다.
 */
create or replace function public.preview_couple_invite(p_code text)
returns table (
  space_id           uuid,
  status             text,
  inviter_nickname   text,
  inviter_avatar_url text,
  started_on         date,
  waiting_answers    integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_space   public.spaces%rowtype;
  v_inviter uuid;
  v_count   integer;
  v_status  text;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  -- 1) 코드로 공간 찾기(없으면 0행)
  select * into v_space from public.spaces s where s.invite_code = upper(btrim(p_code));
  if not found then
    return;
  end if;

  -- 2) 보낸 사람 = 가장 먼저 들어온 구성원
  select m.user_id into v_inviter
  from public.space_members m
  where m.space_id = v_space.id
  order by m.joined_at asc
  limit 1;
  select count(*) into v_count from public.space_members m where m.space_id = v_space.id;

  -- 3) 상태 판정(앞 조건이 먼저 이긴다)
  v_status := case
    when v_space.type::text <> 'couple' then 'not_couple'
    when v_space.couple_ended_at is not null then 'ended'
    when exists (select 1 from public.couple_join_requests q where q.space_id = v_space.id and q.user_id = v_uid) then 'requested'
    when v_space.invite_code_expires_at is not null and v_space.invite_code_expires_at < now() then 'expired'
    when v_space.invite_code_max_uses is not null
         and coalesce(v_space.invite_code_uses_count, 0) >= v_space.invite_code_max_uses then 'max_uses'
    when exists (select 1 from public.space_members m where m.space_id = v_space.id and m.user_id = v_uid) then 'self'
    when v_count >= 2 then 'full'
    when public._is_coupled(v_uid) then 'already_coupled'
    else 'ok'
  end;

  -- 그룹 공간이면 보낸 사람 정보 없이 상태만(옛 화면이 처리)
  if v_status = 'not_couple' then
    return query select v_space.id, v_status, null::text, null::text, null::date, 0;
    return;
  end if;

  return query
    select v_space.id,
           v_status,
           u.nickname,
           u.avatar_url,
           v_space.couple_started_on,
           (select count(*)::integer from public.couple_answers a where a.space_id = v_space.id and a.user_id = v_inviter)
    from public.users u
    where u.id = v_inviter;
end;
$$;


-- ── 4. 초대 수락 = 확인 요청 ────────────────────────────────────────────────────
/**
 * 받은 사람이 «수락»을 누름 — 검사하고 확인 요청을 남긴 뒤 부른 사람에게 알린다. 아직 합류하지 않는다.
 *
 * @param p_code  초대 코드
 * @param p_color 연결되면 쓸 내 구성원 색(#RRGGBB)
 * @returns 요청한 공간 id
 * @throws errcode P0001 + 키: invite_invalid · not_couple · couple_ended · invite_expired · invite_max_uses
 *         · already_member · couple_space_full · already_coupled (084 와 같다)
 * 주의: 같은 곳에 다시 눌러도 요청·알림은 한 번뿐이다. 다른 초대를 수락하면 앞 요청은 그 초대로 옮겨진다.
 */
create or replace function public.accept_couple_invite(p_code text, p_color text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_space   public.spaces%rowtype;
  v_inviter uuid;
  v_nick    text;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  select * into v_space from public.spaces s where s.invite_code = upper(btrim(p_code)) for update;
  if not found then
    raise exception 'invite_invalid' using errcode = 'P0001';
  end if;

  -- 검사(미리보기와 같은 순서)
  if v_space.type::text <> 'couple' then
    raise exception 'not_couple' using errcode = 'P0001';
  end if;
  if v_space.couple_ended_at is not null then
    raise exception 'couple_ended' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.couple_join_requests q where q.space_id = v_space.id and q.user_id = v_uid) then
    return v_space.id;
  end if;
  if v_space.invite_code_expires_at is not null and v_space.invite_code_expires_at < now() then
    raise exception 'invite_expired' using errcode = 'P0001';
  end if;
  if v_space.invite_code_max_uses is not null
     and coalesce(v_space.invite_code_uses_count, 0) >= v_space.invite_code_max_uses then
    raise exception 'invite_max_uses' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.space_members m where m.space_id = v_space.id and m.user_id = v_uid) then
    raise exception 'already_member' using errcode = 'P0001';
  end if;
  if (select count(*) from public.space_members m where m.space_id = v_space.id) >= 2 then
    raise exception 'couple_space_full' using errcode = 'P0001';
  end if;
  if public._is_coupled(v_uid) then
    raise exception 'already_coupled' using errcode = 'P0001';
  end if;

  insert into public.couple_join_requests (user_id, space_id, color)
  values (v_uid, v_space.id, p_color)
  on conflict (user_id) do update set space_id = excluded.space_id, color = excluded.color, created_at = now();

  -- 부른 사람에게 «확인해 주세요»
  select m.user_id into v_inviter from public.space_members m where m.space_id = v_space.id limit 1;
  select u.nickname into v_nick from public.users u where u.id = v_uid;
  insert into public.notifications_queue (space_id, recipient_user_id, actor_user_id, type, payload)
    values (v_space.id, v_inviter, v_uid, 'couple_join_request', jsonb_build_object('actor_nickname', coalesce(v_nick, '')));

  return v_space.id;
end;
$$;

/** 받은 사람이 기다리기를 그만둔다(없으면 아무 일도 없다). 아직 안 나간 확인 알림도 거둔다. */
create or replace function public.cancel_couple_join()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  delete from public.couple_join_requests where user_id = v_uid;
  delete from public.notifications_queue where actor_user_id = v_uid and type = 'couple_join_request' and sent_at is null;
end;
$$;


-- ── 5. 부른 사람의 확인 ─────────────────────────────────────────────────────────
/**
 * 내가 부른 초대에 온 요청 — 먼저 온 것부터. 별명·사진만 준다(이메일 등은 주지 않는다).
 */
create or replace function public.my_couple_join_requests()
returns table (user_id uuid, nickname text, avatar_url text)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id, u.nickname, u.avatar_url
  from public.couple_join_requests q
  join public.users u on u.id = q.user_id
  where q.space_id = public._my_waiting_couple((select auth.uid()))
  order by q.created_at;
$$;

/**
 * 부른 사람의 답.
 *
 * @param p_user 요청한 사람
 * @param p_ok   true = 맞아요(연결) · false = 아니에요(요청을 지우고 코드를 바꾼다 — 그 링크로는 다시 못 온다)
 * @returns true = 연결됨 · false = 연결하지 않음(거절했거나, 그 사이 요청이 사라졌거나, 상대가 다른 사람과 연결됨)
 * 주의: 합류 순서는 090 accept_couple_invite 와 같다(옛 상대면 되살림 → 혼자 시작한 공간 합치기 → 합류).
 */
create or replace function public.answer_couple_join(p_user uuid, p_ok boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_id     uuid;
  v_space  public.spaces%rowtype;
  v_color  text;
  v_target uuid;
  v_solo   record;
  v_nick   text;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  -- 1) 두 사람을 늘 같은 순서로 잠근다(서로 불러 놓고 동시에 «맞아요»를 눌러도 한 줄로 선다)
  perform pg_advisory_xact_lock(hashtextextended('couple_join:' || least(v_uid, p_user)::text, 0));
  perform pg_advisory_xact_lock(hashtextextended('couple_join:' || greatest(v_uid, p_user)::text, 0));

  -- 2) 내 기다리는 공간과 그 사람의 요청. 둘 중 하나라도 없으면 이미 지나간 요청이다
  v_id := public._my_waiting_couple(v_uid);
  select * into v_space from public.spaces s where s.id = v_id for update;
  if not found then
    return false;
  end if;
  delete from public.couple_join_requests q
  where q.user_id = p_user and q.space_id = v_space.id
  returning q.color into v_color;
  if not found then
    return false;
  end if;

  -- 3) 아니에요 — 새 코드로 바꿔 그 링크를 못 쓰게 한다
  if not p_ok then
    update public.spaces
    set invite_code = public._new_invite_code(), invite_code_expires_at = now() + interval '24 hours'
    where id = v_space.id;
    return false;
  end if;

  -- 기다리는 사이 다른 사람과 연결됐다
  if public._is_coupled(p_user) then
    return false;
  end if;

  -- 4) 예전에 연결했던 공간이 아직 있으면 그 공간을 되살리고, 내가 기다리던 공간을 합친다
  select s.id into v_target
  from public.spaces s
  where s.type = 'couple' and s.couple_ended_at is not null
    and exists (select 1 from public.space_members m where m.space_id = s.id and m.user_id = p_user)
    and exists (select 1 from public.space_members m where m.space_id = s.id and m.user_id = v_uid)
  order by s.couple_ended_at desc
  limit 1
  for update of s;

  if v_target is not null then
    update public.spaces
    set couple_ended_at = null, couple_ended_by = null,
        couple_started_on = coalesce(couple_started_on, v_space.couple_started_on)
    where id = v_target;
    perform public._move_couple_records(v_space.id, v_target);
  else
    v_target := v_space.id;
  end if;

  -- 5) 상대가 혼자 시작해 둔 커플 공간을 합친다(보통 0개, 각자 시작을 눌렀으면 1개)
  for v_solo in
    select s.id, s.couple_started_on
    from public.space_members me
    join public.spaces s on s.id = me.space_id and s.type = 'couple' and s.couple_ended_at is null
    where me.user_id = p_user
      and s.id <> v_target
      and (select count(*) from public.space_members x where x.space_id = s.id) = 1
  loop
    update public.spaces set couple_started_on = coalesce(couple_started_on, v_solo.couple_started_on)
    where id = v_target;
    perform public._move_couple_records(v_solo.id, v_target);
  end loop;

  -- 6) 새로 만난 상대면 합류 + 사용 횟수 +1. 되살렸으면 이미 구성원이다
  if v_target = v_space.id then
    insert into public.space_members (space_id, user_id, role, color)
    values (v_target, p_user, 'member', v_color);
    update public.spaces
    set invite_code_uses_count = coalesce(invite_code_uses_count, 0) + 1
    where id = v_target;
  end if;

  -- 7) 이제 둘 다 연결됐으니 남은 요청(다른 사람이 나에게 · 내가 다른 사람에게)은 의미가 없다
  delete from public.couple_join_requests where space_id = v_target or user_id = v_uid;

  -- 8) 기다리던 사람에게 «연결됐어요»
  select u.nickname into v_nick from public.users u where u.id = v_uid;
  insert into public.notifications_queue (space_id, recipient_user_id, actor_user_id, type, payload)
    values (v_target, p_user, v_uid, 'couple_join_approved', jsonb_build_object('actor_nickname', coalesce(v_nick, '')));
  return true;
end;
$$;


-- ── 6. 부르기 = 초대를 24시간 연다 ─────────────────────────────────────────────
/**
 * 지금부터 24시간 쓸 수 있는 초대 코드. 아직 안 만료됐으면 같은 코드를 늘리고(먼저 보낸 링크도 계속 된다),
 * 만료됐으면 새 코드로 바꾼다(옛 링크는 못 쓴다).
 * @returns 초대 코드
 * @throws P0001 no_waiting_couple — 부를 공간이 없음(아직 시작 안 함·이미 연결됨)
 */
create or replace function public.issue_couple_invite()
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := (select auth.uid());
  v_code text;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  update public.spaces s
  set invite_code = case when s.invite_code_expires_at < now() then public._new_invite_code() else s.invite_code end,
      invite_code_expires_at = now() + interval '24 hours'
  where s.id = public._my_waiting_couple(v_uid)
  returning s.invite_code into v_code;
  if v_code is null then
    raise exception 'no_waiting_couple' using errcode = 'P0001';
  end if;
  return v_code;
end;
$$;

-- 이미 보낸 초대도 지금부터 24시간만(만료가 없던 혼자인 커플 공간)
update public.spaces s
set invite_code_expires_at = now() + interval '24 hours'
where s.type = 'couple' and s.couple_ended_at is null and s.invite_code_expires_at is null
  and (select count(*) from public.space_members x where x.space_id = s.id) < 2;


-- ── 7. 1.x 합류 함수 — 커플 공간은 막는다 ──────────────────────────────────────
/** 077 과 같고, 커플 공간이면 invite_invalid 로 끝낸다(확인을 건너뛰는 길을 없앤다). */
create or replace function public.join_space_by_invite_code(p_code text, p_color text)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid   uuid := auth.uid();
  v_space public.spaces%rowtype;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  -- 1) 코드로 Space 를 찾고 잠근다.
  select * into v_space
  from public.spaces
  where invite_code = upper(btrim(p_code))
  for update;
  if not found or v_space.type::text = 'couple' then
    raise exception 'invite_invalid' using errcode = 'P0001';
  end if;

  -- 2) 만료·사용 한도.
  if v_space.invite_code_expires_at is not null and v_space.invite_code_expires_at < now() then
    raise exception 'invite_expired' using errcode = 'P0001';
  end if;
  if v_space.invite_code_max_uses is not null
     and coalesce(v_space.invite_code_uses_count, 0) >= v_space.invite_code_max_uses then
    raise exception 'invite_max_uses' using errcode = 'P0001';
  end if;

  -- 3) 이미 멤버.
  if exists (select 1 from public.space_members where space_id = v_space.id and user_id = v_uid) then
    raise exception 'already_member' using errcode = 'P0001';
  end if;

  -- 4) 가입(role 은 항상 member) + 사용 횟수 +1.
  insert into public.space_members (space_id, user_id, role, color)
  values (v_space.id, v_uid, 'member', p_color);

  update public.spaces
  set invite_code_uses_count = coalesce(invite_code_uses_count, 0) + 1
  where id = v_space.id;

  return v_space.id;
end;
$$;


-- ── 8. 사귄 날 — 둘 다 고칠 수 있다 ────────────────────────────────────────────
/**
 * @param p_space 커플 공간(연결 중 · 내가 구성원)
 * @param p_date  사귄 날, null = 지우기
 * @throws 42501 not_member
 */
create or replace function public.set_couple_started_on(p_space uuid, p_date date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not public.is_active_couple_member(p_space) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  update public.spaces set couple_started_on = p_date where id = p_space;
end;
$$;


-- ── 9. 가입 이름 ───────────────────────────────────────────────────────────────
/**
 * 새 계정의 users 행. 이름은 로그인 제공자가 준 것을 먼저 쓴다:
 *   nickname·display_name(카카오 kakao-auth) → full_name·name(구글) → 이메일 앞부분 → 'User'
 * 빈 글자는 없는 것으로 본다. 이미 있는 계정은 바꾸지 않는다.
 */
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.users (id, email, nickname, avatar_url)
  values (
    new.id,
    new.email,
    coalesce(
      nullif(btrim(new.raw_user_meta_data->>'nickname'), ''),
      nullif(btrim(new.raw_user_meta_data->>'display_name'), ''),
      nullif(btrim(new.raw_user_meta_data->>'full_name'), ''),
      nullif(btrim(new.raw_user_meta_data->>'name'), ''),
      nullif(split_part(new.email, '@', 1), ''),
      'User'
    ),
    new.raw_user_meta_data->>'avatar_url'
  );
  return new;
end;
$$;


-- ── 10. 권한 ───────────────────────────────────────────────────────────────────
revoke all on function public.cancel_couple_join(), public.my_couple_join_requests(),
  public.answer_couple_join(uuid, boolean), public.issue_couple_invite(),
  public.set_couple_started_on(uuid, date) from public, anon;
grant execute on function public.cancel_couple_join(), public.my_couple_join_requests(),
  public.answer_couple_join(uuid, boolean), public.issue_couple_invite(),
  public.set_couple_started_on(uuid, date) to authenticated;


-- ============================================================================
-- 되돌리기
--   090 의 accept_couple_invite, 084 의 preview_couple_invite, 077 의 join_space_by_invite_code 를 다시 실행하고
--   drop function public.cancel_couple_join(), public.my_couple_join_requests(), public.answer_couple_join(uuid, boolean),
--     public.issue_couple_invite(), public.set_couple_started_on(uuid, date),
--     public._my_waiting_couple(uuid), public._new_invite_code(), public._is_coupled(uuid);
--   delete from public.notifications_queue where type in ('couple_join_request', 'couple_join_approved');
--   drop table public.couple_join_requests;
--   095 의 notifications_queue_type_check 를 다시 만들고, handle_new_user 는 nickname → 이메일 앞부분만 보게 되돌린다.
-- ============================================================================
