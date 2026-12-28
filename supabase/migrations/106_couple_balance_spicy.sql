-- ============================================================================
-- 106 — 둘 중 하나 «매운맛»(성인 문제) (2026-12-28, docs/plans/2026-12-28-spicy-balance.md)
--
-- 문제 글은 앱(src/lib/coupleBalance.ts)에 있고 번호 1001~1030 이 매운맛이다. 원래 문제는 1000 보다 작다.
--   1. couple_balance_spicy : 켠 사람 한 줄(성인 확인 시각). 두 사람 모두 있어야 매운맛이 나온다
--   2. couple_balance_now(space)      : 새 앱이 읽는 상태 — 둘 다 켰으면 원래 문제와 매운맛이 번갈아 나온다
--   3. set_couple_spicy(space, on)    : 켜기·끄기. 끄면 그 연결의 매운맛 답을 모두 지운다
--   4. couple_balance_state           : 옛 앱이 읽는다 → 매운맛을 아예 모르게 한다
--   5. pick_couple_balance            : 위 두 상태가 가리키는 지금 문제만 받는다
--   6. 연결을 끊으면 매운맛 켬·답을 지운다(다시 이어도 새로 확인하게)
-- 시험: supabase/tests/106_couple_balance_spicy_test.sql
-- 되돌리기: 파일 맨 아래 주석.
-- ============================================================================
set local lock_timeout = '5s';

create table if not exists public.couple_balance_spicy (
  space_id           uuid not null references public.spaces(id) on delete cascade,
  user_id            uuid not null references public.users(id) on delete cascade,
  adult_confirmed_at timestamptz not null default now(),
  primary key (space_id, user_id)
);
comment on table public.couple_balance_spicy is '둘 중 하나 매운맛을 켠 사람과 성인 확인 시각. 서버 함수만 읽고 쓴다.';
create index if not exists couple_balance_spicy_user_id_idx on public.couple_balance_spicy (user_id);
-- 정책을 만들지 않는다 = 앱은 못 읽는다(102 와 같다)
alter table public.couple_balance_spicy enable row level security;
revoke all on table public.couple_balance_spicy from public, anon, authenticated;


/** 옛 앱이 읽는 상태 — 102 와 같고 매운맛(1000 이상)만 뺐다. */
create or replace function public.couple_balance_state(p_space uuid)
returns table (
  round smallint, my_pick smallint, partner_picked boolean,
  last_round smallint, last_my_pick smallint, last_partner_pick smallint, last_done_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := (select auth.uid());
  v_last smallint;
begin
  if v_uid is null or not public.is_active_couple_member(p_space) then
    raise exception 'not_member' using errcode = '42501';
  end if;

  -- 문제는 번호 순서대로만 풀리므로 «둘 다 고른 가장 큰 번호» 다음이 지금 문제다
  select max(d.r) into v_last
  from (select p.round as r from public.couple_balance_picks p
        where p.space_id = p_space and p.round < 1000 group by p.round having count(*) >= 2) d;

  return query
  select (coalesce(v_last, 0) + 1)::smallint,
         max(p.pick) filter (where p.round > coalesce(v_last, 0) and p.user_id = v_uid),
         coalesce(bool_or(p.round > coalesce(v_last, 0) and p.user_id <> v_uid), false),
         v_last,
         max(p.pick) filter (where p.round = v_last and p.user_id = v_uid),
         max(p.pick) filter (where p.round = v_last and p.user_id <> v_uid),
         max(p.picked_at) filter (where p.round = v_last)
  from public.couple_balance_picks p
  where p.space_id = p_space and p.round >= coalesce(v_last, 1) and p.round < 1000;
end;
$$;


/**
 * 새 앱이 읽는 상태. 둘 다 매운맛을 켰으면 마지막에 끝낸 것이 원래 문제일 때 매운맛을, 매운맛일 때 원래 문제를 준다.
 * 누가 이미 고른 원래 문제가 있으면 그것부터 — 한 사람이 매운맛을 모르는 옛 앱을 써도 서로 다른 문제에서 멈추지 않게.
 * 원래 문제(60개 · 앱 BALANCE_PAIRS 와 같은 수)를 다 풀었으면 매운맛만 이어 준다.
 *
 * @param p_space 커플 공간 id
 * @returns 1행: couple_balance_state 와 같은 칸 + spicy_mine 내가 켰나 · spicy_on 둘 다 켜서 나오는 중인가
 * @raises not_member(42501) — 구성원이 아니거나 끊긴 연결
 */
create or replace function public.couple_balance_now(p_space uuid)
returns table (
  round smallint, my_pick smallint, partner_picked boolean,
  last_round smallint, last_my_pick smallint, last_partner_pick smallint, last_done_at timestamptz,
  spicy_mine boolean, spicy_on boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_mine  boolean;
  v_on    boolean;
  v_plain smallint;     -- 둘 다 고른 가장 큰 원래 문제
  v_spicy smallint;     -- 둘 다 고른 가장 큰 매운맛
  v_last  smallint;     -- 가장 나중에 둘 다 고른 문제
  v_next  smallint;
begin
  if v_uid is null or not public.is_active_couple_member(p_space) then
    raise exception 'not_member' using errcode = '42501';
  end if;

  v_mine := exists (select 1 from public.couple_balance_spicy c where c.space_id = p_space and c.user_id = v_uid);
  -- 두 사람이 있고, 안 켠 사람이 한 명도 없을 때만
  select count(*) >= 2 and count(*) = count(c.user_id) into v_on
  from public.space_members m
  left join public.couple_balance_spicy c on c.space_id = m.space_id and c.user_id = m.user_id
  where m.space_id = p_space;

  select max(d.r) filter (where d.r < 1000), max(d.r) filter (where d.r > 1000),
         (array_agg(d.r order by d.done_at desc, d.r desc))[1]
    into v_plain, v_spicy, v_last
  from (select p.round as r, max(p.picked_at) as done_at from public.couple_balance_picks p
        where p.space_id = p_space and (v_on or p.round < 1000) group by p.round having count(*) >= 2) d;

  v_next := case when v_on and coalesce(v_spicy, 1000) < 1030
                      and (coalesce(v_plain, 0) >= 60
                           or coalesce(v_last, 0) < 1000 and not exists (
                             select 1 from public.couple_balance_picks p where p.space_id = p_space and p.round = coalesce(v_plain, 0) + 1))
                 then coalesce(v_spicy, 1000) + 1 else coalesce(v_plain, 0) + 1 end;

  return query
  select v_next,
         max(p.pick) filter (where p.round = v_next and p.user_id = v_uid),
         coalesce(bool_or(p.round = v_next and p.user_id <> v_uid), false),
         v_last,
         max(p.pick) filter (where p.round = v_last and p.user_id = v_uid),
         max(p.pick) filter (where p.round = v_last and p.user_id <> v_uid),
         max(p.picked_at) filter (where p.round = v_last),
         v_mine, v_on
  from public.couple_balance_picks p
  where p.space_id = p_space and p.round in (v_next, v_last);
end;
$$;


/** 고르기 — 102 와 같고, 옛 상태나 새 상태가 가리키는 지금 문제만 받는다(매운맛은 둘 다 켰을 때만 새 상태에 나온다). */
create or replace function public.pick_couple_balance(p_space uuid, p_round smallint, p_pick smallint)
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
  -- 혼자 고른 기록을 만들지 않는다(연결할 때 공간을 합치는 097 이 이 표를 몰라도 되게)
  if not exists (select 1 from public.space_members m where m.space_id = p_space and m.user_id <> v_uid) then
    raise exception 'no_partner' using errcode = 'P0001';
  end if;

  -- 같은 공간의 고르기를 한 줄로 세운다 — 내가 바꾸는 순간 상대가 골라도 «열린 뒤 바뀌는» 일이 없다
  perform pg_advisory_xact_lock(hashtextextended('couple_balance:' || p_space::text, 0));
  if p_round is null or (
       p_round is distinct from (select s.round from public.couple_balance_state(p_space) s)
       and p_round is distinct from (select n.round from public.couple_balance_now(p_space) n)) then
    raise exception 'stale_round' using errcode = 'P0001';
  end if;

  insert into public.couple_balance_picks as b (space_id, round, user_id, pick)
  values (p_space, p_round, v_uid, p_pick)
  on conflict (space_id, round, user_id) do update set pick = excluded.pick, picked_at = now();
end;
$$;


/**
 * 매운맛 켜기·끄기. 켜기 = 앱이 성인 확인을 받은 뒤에만 부른다.
 * 끄면 이 연결의 매운맛 답(두 사람 것 모두)을 바로 지운다.
 *
 * @param p_space 커플 공간 id
 * @param p_on    켜면 true
 * @raises not_member(42501) · no_partner(P0001)
 */
create or replace function public.set_couple_spicy(p_space uuid, p_on boolean)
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
  -- 끊기와 겹치면 끊기가 끝나길 기다렸다가 다시 본다 — 끊은 뒤에 켬이 남지 않게
  perform 1 from public.spaces s where s.id = p_space and s.couple_ended_at is null for share;
  if not found then
    raise exception 'not_member' using errcode = '42501';
  end if;
  -- 고르기와 같은 줄에 세운다 — 끄는 순간 들어온 답이 남지 않게
  perform pg_advisory_xact_lock(hashtextextended('couple_balance:' || p_space::text, 0));
  if p_on then
    if not exists (select 1 from public.space_members m where m.space_id = p_space and m.user_id <> v_uid) then
      raise exception 'no_partner' using errcode = 'P0001';
    end if;
    insert into public.couple_balance_spicy (space_id, user_id) values (p_space, v_uid) on conflict do nothing;
  else
    delete from public.couple_balance_spicy where space_id = p_space and user_id = v_uid;
    delete from public.couple_balance_picks where space_id = p_space and round > 1000;
  end if;
end;
$$;


/** 연결을 끊으면 매운맛 켬과 답을 지운다. */
create or replace function public.trg_couple_spicy_clear()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.couple_balance_spicy where space_id = new.id;
  delete from public.couple_balance_picks where space_id = new.id and round > 1000;
  return null;
end;
$$;
drop trigger if exists couple_spicy_clear on public.spaces;
create trigger couple_spicy_clear
  after update of couple_ended_at on public.spaces
  for each row when (new.couple_ended_at is not null and old.couple_ended_at is null)
  execute function public.trg_couple_spicy_clear();

revoke execute on function public.couple_balance_now(uuid), public.set_couple_spicy(uuid, boolean), public.trg_couple_spicy_clear() from public, anon, authenticated;
grant  execute on function public.couple_balance_now(uuid), public.set_couple_spicy(uuid, boolean) to authenticated;


-- ============================================================================
-- 되돌리기
-- drop trigger if exists couple_spicy_clear on public.spaces;
-- delete from public.couple_balance_picks where round > 1000;
-- drop function if exists public.trg_couple_spicy_clear(), public.set_couple_spicy(uuid, boolean), public.couple_balance_now(uuid);
-- drop table if exists public.couple_balance_spicy;
-- couple_balance_state 와 pick_couple_balance 는 102 번 본문으로 다시 만든다.
-- ============================================================================
