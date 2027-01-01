-- ============================================================================
-- 114 — 끊은 뒤 보관 90일 → 30일 · 오랜만에 돌아온 사람 알아보기 (2027-01-02 LEAD)
--   1. my_ended_couples : 지난 기록을 30일까지만 보인다(실제 삭제는 Edge Function purge-ended-couples 의 KEEP_DAYS)
--   2. couple_visits    : 회원마다 «앱을 마지막으로 연 때» 하나
--   3. couple_visit(ack): 열 때마다 부른다. 30일 넘게 비웠으면 그때를 돌려주고, 앱이 «아직 함께인가요?»를 묻는다
-- 되돌리기: 파일 맨 아래 주석.
-- ============================================================================

-- ── 1. 지난 기록 30일(090 본문에서 기간만 바꿈) ────────────────────────────────
create or replace function public.my_ended_couples()
returns table (
  space_id         uuid,
  ended_at         timestamptz,
  ended_by         text,
  partner_nickname text,
  photo_count      integer,
  answer_count     integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.id,
         s.couple_ended_at,
         case when s.couple_ended_by = me.user_id then 'me'
              when s.couple_ended_by is not null then 'partner' end,
         p.nickname,
         (select count(*)::int from public.couple_photos  t where t.space_id = s.id),
         (select count(*)::int from public.couple_answers t where t.space_id = s.id and t.user_id = me.user_id)
  from public.space_members me
  join public.spaces s on s.id = me.space_id and s.type = 'couple'
  left join lateral (
    select u.nickname
    from public.space_members m join public.users u on u.id = m.user_id
    where m.space_id = s.id and m.user_id <> me.user_id
    limit 1
  ) p on true
  where me.user_id = (select auth.uid())
    and s.couple_ended_at > now() - interval '30 days'
  order by s.couple_ended_at desc;
$$;
comment on column public.spaces.couple_ended_at is '커플: 연결이 끊긴 시각. null = 연결 중. 끊긴 뒤 30일 보관 후 삭제(LEAD 2027-01-02, 전에는 90일).';

-- ── 2. 마지막으로 연 때 ────────────────────────────────────────────────────────
create table if not exists public.couple_visits (
  user_id uuid primary key references public.users(id) on delete cascade,
  last_at timestamptz not null default now()
);
comment on table public.couple_visits is '회원이 앱을 마지막으로 연 때(114). couple_visit 함수만 읽고 쓴다.';
-- 정책을 두지 않는다 = 앱에서 직접 읽기·쓰기 불가(상대에게도 보이지 않는다)
alter table public.couple_visits enable row level security;
revoke all on public.couple_visits from anon, authenticated;

-- 이미 있는 회원: 로그인 기록으로 채운다 → 지금 떠나 있는 사람도 돌아오면 물을 수 있다
insert into public.couple_visits (user_id, last_at)
select u.id, greatest(a.last_sign_in_at, a.created_at, s.seen)
from public.users u
join auth.users a on a.id = u.id
left join lateral (
  select max(greatest(x.updated_at, x.refreshed_at at time zone 'utc')) as seen
  from auth.sessions x where x.user_id = u.id
) s on true
on conflict (user_id) do nothing;

-- ── 3. 열었다고 알리기 ─────────────────────────────────────────────────────────
/**
 * 앱을 열 때 부른다.
 * @param p_ack true = «아직 함께인가요?»에 답했다 → 지금으로 적는다
 * @returns 30일 넘게 비웠으면 마지막으로 연 때, 아니면 null.
 *          비운 사람은 답할 때까지 시각을 고치지 않는다 — 답하지 않고 앱을 꺼도 다음에 다시 묻는다.
 */
create or replace function public.couple_visit(p_ack boolean default false)
returns timestamptz
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := (select auth.uid());
  v_last timestamptz;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  select v.last_at into v_last from public.couple_visits v where v.user_id = v_uid;
  if not p_ack and v_last < now() - interval '30 days' then
    return v_last;
  end if;
  insert into public.couple_visits as v (user_id, last_at) values (v_uid, now())
  on conflict (user_id) do update set last_at = excluded.last_at;
  return null;
end;
$$;
revoke all on function public.couple_visit(boolean) from public, anon;
grant execute on function public.couple_visit(boolean) to authenticated;

-- 되돌리기: drop function if exists public.couple_visit(boolean); drop table if exists public.couple_visits;
--          my_ended_couples 는 090 본문(90 days)으로 다시 만든다.
