-- ============================================================================
-- 097 여러 상대와 연결 (2026-12-24, LEAD «이미 매칭된 사람이 다른 초대장을 받으면 이중으로 연결 — 최대 50»)
--
-- 정한 것(LEAD 12-24): 둘씩 50개까지(초대마다 둘만의 공간) · 다른 연결은 상대에게 알리지 않음
--                     · 위치는 상대마다 따로 켬 · Pro 는 고른 한 사람에게만
--
-- 옛 앱(2.0.0·2.0.1)과 같이 쓴다: 옛 앱은 새 인자를 보내지 않으므로 기본값(한 사람만)으로 지금과 똑같이 움직인다.
--   옛 앱은 커플 공간을 하나만 보여 줘, 두 번째로 연결되면 첫 연결이 가려지기 때문이다.
--
--   1. 도우미: 연결 수·상한·둘이 이미 연결됐나
--   2. 초대: 미리보기·수락에 p_many · 확인 규칙 · 새 상대 부르기
--   3. 다른 연결이 새지 않게: 구성원 줄은 같은 공간 것만 읽는다
--   4. Pro: 고른 공간 하나에만
--   5. 위치: 상대(공간)마다 한 줄·동의 하나
--   6. 실시간 그리기: 두 상대의 그림이 한 현황에 섞이지 않게
-- 시험: supabase/tests/097_couple_many_test.sql
-- ============================================================================
set local lock_timeout = '5s';


-- ── 1. 도우미 ────────────────────────────────────────────────────────────────
/** 한 사람이 가질 수 있는 연결 수. 앱의 COUPLE_MAX(src/services/coupleService.ts)와 같은 값 */
create or replace function public._couple_max()
returns integer language sql immutable set search_path = ''
as $$ select 50 $$;

/** 그 사람의 연결 수(상대가 들어와 있는 것만 — 혼자 기다리는 자리는 세지 않는다) */
create or replace function public._couple_count(p_user uuid)
returns integer language sql stable security definer set search_path = ''
as $$
  select count(*)::int
  from public.space_members me
  join public.spaces s on s.id = me.space_id and s.type = 'couple' and s.couple_ended_at is null
  where me.user_id = p_user
    and exists (select 1 from public.space_members x where x.space_id = s.id and x.user_id <> p_user);
$$;

/** 두 사람이 지금 연결돼 있나 */
create or replace function public._are_coupled(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.space_members a
    join public.space_members b on b.space_id = a.space_id and b.user_id = p_b
    join public.spaces s on s.id = a.space_id and s.type = 'couple' and s.couple_ended_at is null
    where a.user_id = p_a and p_a <> p_b
  );
$$;

revoke all on function public._couple_max(), public._couple_count(uuid), public._are_coupled(uuid, uuid)
  from public, anon, authenticated;


-- ── 2. 초대 ──────────────────────────────────────────────────────────────────
alter table public.couple_join_requests add column if not exists many boolean not null default false;
comment on column public.couple_join_requests.many is '여러 연결을 보여 줄 수 있는 앱(2.1~)에서 수락했나 — 아니면 이미 연결된 사람은 확인할 때 막는다(097)';

-- 인자가 늘어 새 함수가 된다 → 옛것을 지워야 어느 쪽을 부를지 헷갈리지 않는다
drop function public.preview_couple_invite(text);
drop function public.accept_couple_invite(text, text);

/**
 * 초대 미리보기(096 과 같고 p_many 가 늘었다).
 * p_many = 여러 연결을 보여 줄 수 있는 앱인가. true 면 이미 연결이 있어도 «그 사람»과의 연결이 아니면 ok.
 */
create or replace function public.preview_couple_invite(p_code text, p_many boolean default false)
 RETURNS TABLE(space_id uuid, status text, inviter_nickname text, inviter_avatar_url text, started_on date, waiting_answers integer)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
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
    when not p_many and public._is_coupled(v_uid) then 'already_coupled'
    -- 새 앱: 이미 연결된 «그 사람»의 초대만 막는다
    when public._are_coupled(v_uid, v_inviter) then 'already_coupled'
    when public._couple_count(v_uid) >= public._couple_max() then 'couple_limit'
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

/** 수락 = 확인 요청(096 과 같고 p_many 가 늘었다 — 뜻은 미리보기와 같다) */
create or replace function public.accept_couple_invite(p_code text, p_color text, p_many boolean default false)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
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
  select m.user_id into v_inviter from public.space_members m where m.space_id = v_space.id limit 1;
  if (not p_many and public._is_coupled(v_uid)) or public._are_coupled(v_uid, v_inviter) then
    raise exception 'already_coupled' using errcode = 'P0001';
  end if;
  if public._couple_count(v_uid) >= public._couple_max() then
    raise exception 'couple_limit' using errcode = 'P0001';
  end if;

  insert into public.couple_join_requests (user_id, space_id, color, many)
  values (v_uid, v_space.id, p_color, p_many)
  on conflict (user_id) do update
    set space_id = excluded.space_id, color = excluded.color, many = excluded.many, created_at = now();

  -- 부른 사람에게 «확인해 주세요»
  select u.nickname into v_nick from public.users u where u.id = v_uid;
  insert into public.notifications_queue (space_id, recipient_user_id, actor_user_id, type, payload)
    values (v_space.id, v_inviter, v_uid, 'couple_join_request', jsonb_build_object('actor_nickname', coalesce(v_nick, '')));

  return v_space.id;
end;
$$;

revoke all on function public.preview_couple_invite(text, boolean), public.accept_couple_invite(text, text, boolean) from public, anon;
grant execute on function public.preview_couple_invite(text, boolean), public.accept_couple_invite(text, text, boolean) to authenticated;

/** 두 기록 합치기(084·096) — 위치만 옮기지 않게 바꿨다 */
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

/** «○○님이 맞나요?»에 답하기(096) — 이미 연결이 있는 사람끼리도 되게 넓혔다 */
create or replace function public.answer_couple_join(p_user uuid, p_ok boolean)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_id     uuid;
  v_space  public.spaces%rowtype;
  v_color  text;
  v_many   boolean;
  v_had    boolean;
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
  returning q.color, q.many into v_color, v_many;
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

  -- 기다리는 사이 다른 사람과 연결됐다 — 옛 앱으로 수락한 사람은 한 명과만 연결된다
  v_had := public._is_coupled(p_user);
  if v_had and not v_many then
    return false;
  end if;
  -- 이미 둘이 연결돼 있거나, 어느 한쪽이 상한에 닿았다
  if public._are_coupled(v_uid, p_user)
     or public._couple_count(v_uid) >= public._couple_max()
     or public._couple_count(p_user) >= public._couple_max() then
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
  --    이미 다른 연결이 있던 사람의 빈 공간은 «제3자를 부르는 자리»라 건드리지 않는다
  for v_solo in
    select s.id, s.couple_started_on
    from public.space_members me
    join public.spaces s on s.id = me.space_id and s.type = 'couple' and s.couple_ended_at is null
    where me.user_id = p_user
      and not v_had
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

  -- 7) 의미가 없어진 요청을 지운다: 이 자리에 온 다른 사람 것 · 내가 이 상대에게 낸 것 · 옛 앱으로 낸 내 것(한 명만 되므로)
  delete from public.couple_join_requests q
  where q.space_id in (v_target, v_space.id)
     or (q.user_id = v_uid
         and (not q.many or exists (select 1 from public.space_members m where m.space_id = q.space_id and m.user_id = p_user)));

  -- 8) 기다리던 사람에게 «연결됐어요»
  select u.nickname into v_nick from public.users u where u.id = v_uid;
  insert into public.notifications_queue (space_id, recipient_user_id, actor_user_id, type, payload)
    values (v_target, p_user, v_uid, 'couple_join_approved', jsonb_build_object('actor_nickname', coalesce(v_nick, '')));
  return true;
end;
$$;

/**
 * 새 상대 부르기 — 이미 연결이 있는 사람이 또 부를 자리를 마련하고 24시간짜리 코드를 준다.
 * 부르는 자리는 한 번에 하나라 이미 있으면 그것을 쓴다(두 번 눌러도 하나).
 * @param p_name  공간 이름(화면에는 안 보인다)
 * @param p_color 내 색
 * @raise couple_limit 연결이 이미 상한
 */
create or replace function public.couple_invite_another(p_name text, p_color text)
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id  uuid;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('couple_join:' || v_uid::text, 0));
  if public._couple_count(v_uid) >= public._couple_max() then
    raise exception 'couple_limit' using errcode = 'P0001';
  end if;
  if public._my_waiting_couple(v_uid) is null then
    insert into public.spaces (name, type, invite_code, created_by)
    values (p_name, 'couple', public._new_invite_code(), v_uid) returning id into v_id;
    insert into public.space_members (space_id, user_id, role, color) values (v_id, v_uid, 'owner', p_color);
  end if;
  return public.issue_couple_invite();
end;
$$;
revoke all on function public.couple_invite_another(text, text) from public, anon;
grant execute on function public.couple_invite_another(text, text) to authenticated;


-- ── 3. 다른 연결이 새지 않게 ─────────────────────────────────────────────────
-- 전에는 «나와 같은 공간에 있는 사람의 모든 구성원 줄»이 읽혀, 상대가 다른 공간에도 있다는 것이 보였다.
drop policy space_members_select_own_spaces on public.space_members;
-- 내 줄 조건은 빼면 안 된다: get_member_space_ids 는 stable 이라 같은 문장에서 방금 넣은 내 줄을 못 봐서,
-- 앱의 createSpace(insert … returning)가 거절된다(011 과 같은 이유 · 시험 T26).
create policy space_members_select_own_spaces on public.space_members for select
  using (user_id = (select auth.uid())
         or space_id in (select g.space_id from public.get_member_space_ids((select auth.uid())) g));


-- ── 4. Pro — 고른 공간 하나에만 ───────────────────────────────────────────────
create table if not exists public.couple_pro_shares (
  user_id    uuid primary key references public.users(id)  on delete cascade,
  space_id   uuid not null    references public.spaces(id) on delete cascade,
  updated_at timestamptz not null default now()
);
create index if not exists couple_pro_shares_space_idx on public.couple_pro_shares (space_id);
comment on table public.couple_pro_shares is 'Pro 를 함께 쓸 상대(공간)를 고른 기록(097). 서버 함수로만 읽고 쓴다. 안 골랐으면 가장 먼저 연결된 상대.';
alter table public.couple_pro_shares enable row level security;
revoke all on public.couple_pro_shares from public, anon, authenticated;

/** 그 사람의 Pro 를 함께 쓰는 공간 — 고른 곳(아직 연결 중일 때) → 없으면 가장 먼저 연결된 곳 → 연결이 없으면 null */
create or replace function public._couple_pro_space(p_user uuid)
returns uuid language sql stable security definer set search_path = ''
as $$
  select s.id
  from public.space_members me
  join public.spaces s          on s.id = me.space_id and s.type = 'couple' and s.couple_ended_at is null
  join public.space_members you on you.space_id = s.id and you.user_id <> p_user
  left join public.couple_pro_shares p on p.user_id = p_user and p.space_id = s.id
  where me.user_id = p_user
  order by (p.space_id is not null) desc, greatest(me.joined_at, you.joined_at), s.id
  limit 1;
$$;

/** 상대가 나에게 Pro 를 나눠 주고 있나 */
create or replace function public._couple_given_pro(p_user uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.space_members me
    join public.spaces s           on s.id = me.space_id and s.type = 'couple' and s.couple_ended_at is null
    join public.space_members them on them.space_id = me.space_id and them.user_id <> me.user_id
    join public.users u            on u.id = them.user_id and u.subscription_plan = 'pro'
    where me.user_id = p_user
      and public._couple_pro_space(them.user_id) = me.space_id
  );
$$;

/** 실제로 쓰는 요금제 — 본인이 Pro 거나 상대가 나눠 주면 'pro'. 호출자 확인은 couple_effective_plan 이 한다 */
create or replace function public._couple_plan(p_user uuid)
returns text language sql stable security definer set search_path = ''
as $$
  select case
    when exists (select 1 from public.users u where u.id = p_user and u.subscription_plan = 'pro')
      or public._couple_given_pro(p_user) then 'pro'
    else 'free' end;
$$;
revoke all on function public._couple_pro_space(uuid), public._couple_given_pro(uuid), public._couple_plan(uuid)
  from public, anon, authenticated;

create or replace function public.couple_partner_is_pro()
returns boolean language sql stable security definer set search_path = ''
as $$ select public._couple_given_pro((select auth.uid())); $$;

create or replace function public.couple_effective_plan(p_user uuid)
returns text language plpgsql stable security definer set search_path = ''
as $$
declare
  jwt_role text := coalesce(current_setting('request.jwt.claims', true)::json->>'role', '');
begin
  -- 본인 또는 service_role 만
  if p_user is distinct from (select auth.uid()) and jwt_role <> 'service_role' then
    raise exception 'couple_effective_plan: forbidden' using errcode = '42501';
  end if;
  return public._couple_plan(p_user);
end;
$$;

/** 무료 사진 100장 한도(087) — Pro 판정을 «올리는 사람» 기준으로 */
create or replace function public.enforce_couple_photo_limit()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
as $$
declare
  -- 앱의 COUPLE_PHOTO_FREE_LIMIT(src/services/couplePhotoService.ts)와 같은 값이어야 한다
  v_limit constant int := 100;
  v_count int;
begin
  -- 올리는 사람이 Pro(본인 결제 또는 상대가 나눠 줌)면 제한 없음 — 앱의 isPro 와 같은 기준
  if public._couple_plan(new.uploaded_by) = 'pro' then
    return new;
  end if;

  -- 같은 공간의 동시 올리기를 줄 세워 100장을 정확히 지킨다(공간별 잠금, 트랜잭션 끝에 풀림)
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.space_id::text, 87));

  select count(*) into v_count from public.couple_photos p where p.space_id = new.space_id;
  if v_count >= v_limit then
    raise exception 'couple_photo_limit' using errcode = 'P0001', hint = 'free couples can keep 100 photos';
  end if;
  return new;
end;
$$;

/** 내 Pro 를 함께 쓰는 공간(연결이 없으면 null) */
create or replace function public.couple_pro_space()
returns uuid language sql stable security definer set search_path = ''
as $$ select public._couple_pro_space((select auth.uid())); $$;

/** Pro 를 함께 쓸 상대를 고른다 @raise not_member 연결 중인 내 공간이 아니거나 상대가 없다 */
create or replace function public.set_couple_pro_space(p_space uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not public.is_active_couple_member(p_space)
     or not exists (select 1 from public.space_members m where m.space_id = p_space and m.user_id <> v_uid) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  insert into public.couple_pro_shares (user_id, space_id) values (v_uid, p_space)
  on conflict (user_id) do update set space_id = excluded.space_id, updated_at = now();
end;
$$;
revoke all on function public.couple_pro_space(), public.set_couple_pro_space(uuid) from public, anon;
grant execute on function public.couple_pro_space(), public.set_couple_pro_space(uuid) to authenticated;


-- ── 5. 위치 — 상대(공간)마다 한 줄, 동의 하나 ────────────────────────────────
alter table public.couple_locations drop constraint couple_locations_pkey;
alter table public.couple_locations add primary key (user_id, space_id);

alter table public.couple_location_consents
  add column if not exists space_id uuid references public.spaces(id) on delete set null;
comment on column public.couple_location_consents.space_id is '누구에게 보여 주기로 했나(그 상대와의 공간). 공간이 지워지면 null — 동의한 때와 거둔 때는 남는다(097)';
update public.couple_location_consents c set space_id = l.space_id
  from public.couple_locations l where l.user_id = c.user_id and c.revoked_at is null and c.space_id is null;
drop index public.couple_location_consents_active_uidx;
create unique index couple_location_consents_active_uidx
  on public.couple_location_consents (user_id, space_id) where revoked_at is null;
create index if not exists couple_location_consents_space_idx on public.couple_location_consents (space_id);

/** 위치 줄이 사라지면(끄기·연결 끊기) 그 상대에게 한 동의도 끝난다 */
create or replace function public.trg_couple_location_gone()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.couple_location_consents set revoked_at = now()
   where user_id = old.user_id and space_id = old.space_id and revoked_at is null;
  return null;
end;
$$;

drop function public.couple_location_start(uuid, text, boolean);
/**
 * 그 상대에게 켜기.
 * p_many = 상대마다 따로 켜는 앱인가. 옛 앱의 약관은 «한 사람에게만»이라, 옛 앱에서 켜면 다른 상대 것은 끈다.
 */
create function public.couple_location_start(p_space uuid, p_terms text, p_digest boolean, p_many boolean default false)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not public.is_active_couple_member(p_space) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  if not p_many then
    delete from public.couple_locations where user_id = v_uid and space_id <> p_space;   -- 동의는 트리거가 거둔다
  end if;
  update public.couple_location_consents set revoked_at = now()
   where user_id = v_uid and space_id = p_space and revoked_at is null;
  insert into public.couple_location_consents (user_id, space_id, terms_version, digest) values (v_uid, p_space, p_terms, p_digest);
  insert into public.couple_locations (user_id, space_id, sharing_enabled) values (v_uid, p_space, true)
  on conflict (user_id, space_id) do update set sharing_enabled = true;
end;
$$;

/**
 * 새 위치를 고른 상대들에게 올린다.
 * @param p_spaces 보낼 공간들(이 휴대폰에서 멈춘 상대는 뺀다). null = 켜 둔 전부
 * @returns p_spaces 중 아직 켜져 있는 공간 — 빠진 것은 다른 기기에서 껐거나 연결이 끊긴 것
 */
create or replace function public.couple_location_put_many(
  p_spaces uuid[], p_lat double precision, p_lng double precision, p_accuracy real, p_at timestamptz)
returns uuid[] language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_on  uuid[];
begin
  select coalesce(array_agg(l.space_id), '{}') into v_on
    from public.couple_locations l
   where l.user_id = v_uid and l.sharing_enabled
     and (p_spaces is null or l.space_id = any (p_spaces))
     and public.is_active_couple_member(l.space_id)
     and exists (select 1 from public.couple_location_consents c
                  where c.user_id = v_uid and c.space_id = l.space_id and c.revoked_at is null);

  -- 휴대폰 시계가 앞서 가도 앞날의 시각은 남기지 않는다(다음 위치가 «옛것»으로 버려지지 않게)
  with moved as (
    update public.couple_locations l
       set lat = p_lat, lng = p_lng, accuracy_m = p_accuracy, located_at = least(p_at, now())
     where l.user_id = v_uid and l.space_id = any (v_on)
       and (l.located_at is null or l.located_at <= least(p_at, now()) - interval '10 seconds')
    returning l.space_id
  )
  insert into public.couple_location_logs (user_id, receiver_id)
  select v_uid, (select m.user_id from public.space_members m where m.space_id = moved.space_id and m.user_id <> v_uid limit 1)
    from moved;
  return v_on;
end;
$$;

/**
 * 옛 앱용 — 켜 둔 한 사람에게 올린다. false = 켜 둔 곳이 없다(옛 앱은 이 답을 받으면 보내기를 멈춘다).
 * 둘 이상에게 켰으면 새 앱을 쓰는 것이다 → 옛 앱 기기는 상대마다 멈춘 것을 모르므로 보내지 않게 한다.
 */
create or replace function public.couple_location_put(p_lat double precision, p_lng double precision, p_accuracy real, p_at timestamptz)
returns boolean language sql security definer set search_path = ''
as $$
  select case
    when (select count(*) from public.couple_locations l where l.user_id = (select auth.uid()) and l.sharing_enabled) > 1 then false
    else cardinality(public.couple_location_put_many(null, p_lat, p_lng, p_accuracy, p_at)) > 0
  end;
$$;

drop function public.couple_location_stop();
/** 끄기 — 그 상대에게 준 위치와 내역을 지운다. p_space 가 없으면 전부(옛 앱·로그아웃) */
create function public.couple_location_stop(p_space uuid default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  delete from public.couple_location_logs g
   where g.user_id = v_uid
     and (p_space is null
          or g.receiver_id in (select m.user_id from public.space_members m where m.space_id = p_space and m.user_id <> v_uid));
  delete from public.couple_locations l
   where l.user_id = v_uid and (p_space is null or l.space_id = p_space);   -- 동의는 트리거가 거둔다
end;
$$;

revoke all on function public.couple_location_start(uuid, text, boolean, boolean), public.couple_location_stop(uuid),
  public.couple_location_put_many(uuid[], double precision, double precision, real, timestamptz) from public, anon;
grant execute on function public.couple_location_start(uuid, text, boolean, boolean), public.couple_location_stop(uuid),
  public.couple_location_put_many(uuid[], double precision, double precision, real, timestamptz) to authenticated;

/** 하루 한 번(095) — 30일마다 상대별로 «몇 번 줬는지» 알리고, 6개월 지난 기록을 지운다 */
create or replace function public.couple_location_daily()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
as $$
begin
  with due as (
    select c.id, c.user_id, c.space_id, coalesce(c.digested_at, c.agreed_at) as since
      from public.couple_location_consents c
     where c.revoked_at is null and c.digest and coalesce(c.digested_at, c.agreed_at) <= now() - interval '30 days'
  ), counted as (
    -- 동의는 상대마다 하나 → 그 공간의 상대에게 준 것만 센다
    select d.user_id, d.space_id, l.receiver_id, count(*)::int as times
      from due d
      join public.space_members m on m.space_id = d.space_id and m.user_id <> d.user_id
      join public.couple_location_logs l
        on l.user_id = d.user_id and l.receiver_id = m.user_id and l.provided_at > d.since
     group by d.user_id, d.space_id, l.receiver_id
  ), queued as (
    insert into public.notifications_queue (space_id, recipient_user_id, actor_user_id, type, payload)
    select c.space_id, c.user_id, c.receiver_id, 'couple_location_digest',
           jsonb_build_object('actor_nickname', coalesce(u.nickname, ''), 'times', c.times)
      from counted c
      left join public.users u on u.id = c.receiver_id
  )
  update public.couple_location_consents c set digested_at = now() from due where c.id = due.id;

  delete from public.couple_location_logs where provided_at < now() - interval '6 months';
end;
$$;


-- ── 6. 실시간 그리기 ─────────────────────────────────────────────────────────
-- 현황은 받는 사람마다 하나다 → 누구의 그림을 보여 주는 중인지 적어, 그동안 다른 상대의 획은 받지 않는다
alter table public.live_drawing_devices add column if not exists showing_space uuid references public.spaces(id) on delete set null;
comment on column public.live_drawing_devices.showing_space is '지금 현황에 보이는 그림의 커플 공간(097)';

/** 그리는 사람의 획을 어디로 보낼지 정한다(093 과 같고, 다른 상대가 그리는 중이면 'none') */
create or replace function public.live_drawing_target(p_sender uuid, p_space uuid, p_finish boolean)
returns table (action text, token text, sender_name text, locale text, receiver uuid)
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_partner uuid;
  v_locale  text;
  v_name    text;
  v_other   boolean;
  d         public.live_drawing_devices;
begin
  select m.user_id, u.locale into v_partner, v_locale
    from public.spaces s
    join public.space_members me on me.space_id = s.id and me.user_id = p_sender
    join public.space_members m  on m.space_id = s.id and m.user_id <> p_sender
    join public.users u on u.id = m.user_id and u.push_enabled is not false
   where s.id = p_space and s.type = 'couple' and s.couple_ended_at is null
   limit 1;
  if v_partner is not null then
    select * into d from public.live_drawing_devices x where x.user_id = v_partner for update;
  end if;

  -- 다른 상대의 현황인가. 3분(STALE_AFTER) 넘게 새 획이 없으면 그만둔 것으로 보고 자리를 내준다
  v_other := d.showing_space is not null and d.showing_space <> p_space;
  if d.user_id is null
     or (v_other and (p_finish
                      or (coalesce(d.finished_at < d.started_at, true) and d.updated_at > now() - interval '3 minutes'))) then
    return query select 'none', null::text, null::text, null::text, null::uuid;
    return;
  end if;
  select coalesce(u.nickname, '') into v_name from public.users u where u.id = p_sender;

  -- 떠 있는 현황 — 시스템이 8시간이면 끝내므로 그보다 오래된 토큰은 버린다
  if not v_other and d.update_token is not null and d.started_at > now() - interval '8 hours' then
    update public.live_drawing_devices x
       set updated_at = now(),
           finished_at  = case when p_finish then now() else x.finished_at end,
           update_token = case when p_finish then null else x.update_token end
     where x.user_id = v_partner;
    return query select 'update', d.update_token, v_name, v_locale, v_partner;
    return;
  end if;
  if p_finish then
    -- 고칠 토큰이 아직 없다 — 끝났다고 적어 두면, 토큰이 올 때 앱이 스스로 내린다
    update public.live_drawing_devices x set finished_at = now() where x.user_id = v_partner;
    return query select 'none', null::text, null::text, null::text, null::uuid;
    return;
  end if;
  -- 방금 띄웠으면 기다린다(획마다 새 현황이 하나씩 뜨지 않게)
  if not v_other and d.started_at > now() - interval '30 seconds' and coalesce(d.finished_at < d.started_at, true) then
    return query select 'wait', null::text, v_name, v_locale, v_partner;
    return;
  end if;
  update public.live_drawing_devices x
     set started_at = now(), updated_at = now(), finished_at = null, update_token = null, showing_space = p_space
   where x.user_id = v_partner;
  return query select 'start', d.start_token, v_name, v_locale, v_partner;
end;
$$;

notify pgrst, 'reload schema';
