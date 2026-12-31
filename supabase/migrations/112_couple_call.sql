-- ============================================================================
-- 112 — 홈에서 상대 부르기 · 쿨타임 1분 (2026-12-31)
--   1. call_couple_partner(space) : 상대에게 «불러요» 알림. 1분에 한 번
--   2. call_couple_to_draw(space) : 103 의 10분을 1분으로(나머지는 그대로)
-- 알림 종류 'couple_call' 은 111 에서 넣었다 → 111 다음에 적용한다.
-- 되돌리기: 파일 맨 아래 주석.
-- ============================================================================

/**
 * @returns sent = 보냈나(쿨타임이면 false) · wait_seconds = 다시 부를 수 있을 때까지 남은 초
 * @raises not_member(42501) — 구성원이 아니거나 끊긴 연결
 */
create or replace function public.call_couple_partner(p_space uuid)
returns table (sent boolean, wait_seconds int)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := (select auth.uid());
  v_last timestamptz;
begin
  if v_uid is null or not public.is_active_couple_member(p_space) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  -- 두 기기에서 동시에 눌러도 하나만 간다
  perform pg_advisory_xact_lock(hashtextextended('couple_call:' || v_uid::text, 0));
  select max(q.created_at) into v_last from public.notifications_queue q
   where q.space_id = p_space and q.actor_user_id = v_uid and q.type = 'couple_call';
  if v_last > now() - interval '1 minute' then
    return query select false, ceil(extract(epoch from v_last + interval '1 minute' - now()))::int;
    return;
  end if;
  insert into public.notifications_queue (space_id, recipient_user_id, actor_user_id, type, payload)
  select p_space, m.user_id, v_uid, 'couple_call', jsonb_build_object('actor_nickname', coalesce(u.nickname, ''))
    from public.space_members m
    left join public.users u on u.id = v_uid
   where m.space_id = p_space and m.user_id <> v_uid;
  return query select true, 60;
end;
$$;
comment on function public.call_couple_partner(uuid) is '홈에서 상대 부르기 — 알림 한 번, 1분에 한 번(112).';
revoke all on function public.call_couple_partner(uuid) from public, anon;
grant execute on function public.call_couple_partner(uuid) to authenticated;

create or replace function public.call_couple_to_draw(p_space uuid)
returns boolean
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
  -- 두 기기에서 동시에 눌러도 하나만 간다
  perform pg_advisory_xact_lock(hashtextextended('couple_draw_call:' || v_uid::text, 0));
  if exists (select 1 from public.notifications_queue q
              where q.space_id = p_space and q.actor_user_id = v_uid and q.type = 'couple_draw_call'
                and q.created_at > now() - interval '1 minute') then
    return false;
  end if;
  insert into public.notifications_queue (space_id, recipient_user_id, actor_user_id, type, payload)
  select p_space, m.user_id, v_uid, 'couple_draw_call', jsonb_build_object('actor_nickname', coalesce(u.nickname, ''))
    from public.space_members m
    left join public.users u on u.id = v_uid
   where m.space_id = p_space and m.user_id <> v_uid;
  return true;
end;
$$;

-- 되돌리기: drop function if exists public.call_couple_partner(uuid); · call_couple_to_draw 는 103 본문으로 다시 만든다.
