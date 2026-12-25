-- ============================================================================
-- 102 — 둘 중 하나(밸런스 게임) (2026-12-25, docs/plans/2026-12-25-balance.md)
--
-- 추가만 한다(옛 앱은 쓰지 않는다). 문제 글은 앱(src/lib/coupleBalance.ts)에 있고 여기에는 번호와 고른 쪽만 둔다.
--   1. couple_balance_picks : 문제 번호마다 한 사람 한 줄. 앱은 직접 읽고 쓰지 못한다(함수 둘로만)
--   2. couple_balance_state(space)            : 지금 문제 + 마지막으로 둘 다 고른 문제
--   3. pick_couple_balance(space, round, pick): 고르기 · 상대가 고르기 전까지 바꾸기
-- 시험: supabase/tests/102_couple_balance_test.sql
-- 되돌리기: 파일 맨 아래 주석.
-- ============================================================================

create table if not exists public.couple_balance_picks (
  space_id  uuid not null references public.spaces(id) on delete cascade,
  round     smallint not null check (round > 0),
  user_id   uuid not null references public.users(id) on delete cascade,
  pick      smallint not null check (pick in (0, 1)),
  picked_at timestamptz not null default now(),
  primary key (space_id, round, user_id)
);
comment on table public.couple_balance_picks is '둘 중 하나 — 문제 번호마다 고른 쪽(0·1). 서버 함수만 읽고 쓴다.';
create index if not exists couple_balance_picks_user_id_idx on public.couple_balance_picks (user_id);

-- 정책을 만들지 않는다 = 앱은 못 읽는다. 상대 선택이 먼저 새지 않게 상태 함수가 가려서 준다.
alter table public.couple_balance_picks enable row level security;
revoke all on table public.couple_balance_picks from public, anon, authenticated;


/**
 * 지금 문제와 마지막으로 둘 다 고른 문제. «오늘 끝냈으니 내일 새 문제»는 앱이 기기 날짜로 판정한다(085 와 같다).
 *
 * @param p_space 커플 공간 id
 * @returns 1행: round 지금 문제 번호(1부터) · my_pick 내 선택(없으면 null) · partner_picked 상대가 골랐나(무엇인지는 주지 않는다)
 *          last_round·last_my_pick·last_partner_pick·last_done_at 마지막으로 둘 다 고른 문제(없으면 null)
 * @raises not_member(42501) — 구성원이 아니거나 끊긴 연결
 */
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
        where p.space_id = p_space group by p.round having count(*) >= 2) d;

  return query
  select (coalesce(v_last, 0) + 1)::smallint,
         max(p.pick) filter (where p.round > coalesce(v_last, 0) and p.user_id = v_uid),
         coalesce(bool_or(p.round > coalesce(v_last, 0) and p.user_id <> v_uid), false),
         v_last,
         max(p.pick) filter (where p.round = v_last and p.user_id = v_uid),
         max(p.pick) filter (where p.round = v_last and p.user_id <> v_uid),
         max(p.picked_at) filter (where p.round = v_last)
  from public.couple_balance_picks p
  where p.space_id = p_space and p.round >= coalesce(v_last, 1);
end;
$$;


/**
 * 고르기. 상대가 고르기 전까지는 다시 눌러 바꿀 수 있다.
 *
 * @param p_space 커플 공간 id
 * @param p_round 화면에 보이던 문제 번호 — 그사이 끝난 문제면 거절해 앱이 다시 읽게 한다
 * @param p_pick  0 = 왼쪽, 1 = 오른쪽
 * @raises not_member(42501) · no_partner · stale_round(P0001)
 */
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
  if p_round is distinct from (select s.round from public.couple_balance_state(p_space) s) then
    raise exception 'stale_round' using errcode = 'P0001';
  end if;

  insert into public.couple_balance_picks as b (space_id, round, user_id, pick)
  values (p_space, p_round, v_uid, p_pick)
  on conflict (space_id, round, user_id) do update set pick = excluded.pick, picked_at = now();
end;
$$;

revoke execute on function public.couple_balance_state(uuid), public.pick_couple_balance(uuid, smallint, smallint) from public, anon;
grant  execute on function public.couple_balance_state(uuid), public.pick_couple_balance(uuid, smallint, smallint) to authenticated;


-- ============================================================================
-- 되돌리기
-- drop function if exists public.pick_couple_balance(uuid, smallint, smallint), public.couple_balance_state(uuid);
-- drop table if exists public.couple_balance_picks;
-- ============================================================================
