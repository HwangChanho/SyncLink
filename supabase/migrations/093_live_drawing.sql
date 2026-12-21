-- 093 그리는 동안 실시간으로 보이기 (2026-12-21 · 2.0 단계 D-2, Dynamic Island·잠금 화면 실시간 현황)
--
-- 상대 iPhone 에 «실시간 현황»을 띄우려면 Apple 이 주는 토큰 두 가지가 필요하다.
--   start_token  — 앱이 꺼져 있어도 새 현황을 띄우는 토큰(기기마다 하나, iOS 17.2 이상)
--   update_token — 지금 떠 있는 현황 하나를 고치는 토큰(뜰 때마다 새로 나온다)
-- 앱은 토큰을 register_live_token 으로 맡기고, Edge Function live-drawing 만 live_drawing_target 으로 꺼내 쓴다.
-- 토큰은 표에서 직접 읽거나 쓸 수 없다(정책 없음 = 모두 막힘).
-- ============================================================================

create table if not exists public.live_drawing_devices (
  user_id         uuid primary key references public.users(id) on delete cascade,
  start_token     text not null check (length(start_token) between 32 and 400),
  update_token    text check (length(update_token) between 32 and 400),
  /** 마지막으로 현황을 띄우라고 보낸 시각 */
  started_at      timestamptz,
  /** 마지막으로 끝낸 시각 */
  finished_at     timestamptz,
  updated_at      timestamptz not null default now()
);
comment on table public.live_drawing_devices is
  '실시간 그리기 현황을 받을 iPhone(사람마다 마지막에 쓴 한 대). 앱은 RPC 로만 쓰고, 읽기는 서버만';
alter table public.live_drawing_devices enable row level security;
revoke all on public.live_drawing_devices from public, anon, authenticated;
-- 새 표에 기본으로 붙지 않을 수 있어 명시한다(Edge Function 이 못 쓰는 토큰을 지운다)
grant select, insert, update, delete on public.live_drawing_devices to service_role;

/**
 * 내 iPhone 의 토큰을 맡긴다.
 *
 * @param p_kind  'start' = 새 현황을 띄우는 토큰 · 'update' = 지금 떠 있는 현황의 토큰
 * @param p_token 토큰(16진 글)
 * @returns 'update' 를 맡겼는데 그림이 이미 끝났으면 true — 앱이 현황을 바로 내린다
 *          (아주 짧게 그리면 토큰보다 «끝» 이 먼저 지나간다)
 */
create or replace function public.register_live_token(p_kind text, p_token text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_over boolean;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_kind = 'start' then
    -- 한 기기를 두 사람이 번갈아 쓰면 마지막에 로그인한 사람 것이다
    delete from public.live_drawing_devices where start_token = p_token and user_id <> v_uid;
    insert into public.live_drawing_devices (user_id, start_token) values (v_uid, p_token)
    on conflict (user_id) do update set start_token = excluded.start_token, updated_at = now();
    return false;
  elsif p_kind = 'update' then
    update public.live_drawing_devices
       set update_token = p_token, updated_at = now()
     where user_id = v_uid
    returning coalesce(finished_at > started_at, false) into v_over;
    return coalesce(v_over, false);
  end if;
  raise exception 'unknown kind' using errcode = '22023';
end;
$$;
revoke execute on function public.register_live_token(text, text) from public, anon;
grant execute on function public.register_live_token(text, text) to authenticated;

/** 로그아웃 — 이 사람에게는 더 띄우지 않는다 */
create or replace function public.forget_live_device()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.live_drawing_devices where user_id = auth.uid();
$$;
revoke execute on function public.forget_live_device() from public, anon;
grant execute on function public.forget_live_device() to authenticated;

/**
 * 그리는 사람의 획을 어디로 보낼지 정한다(Edge Function live-drawing 전용).
 *
 * @param p_sender 그리는 사람(함수가 로그인으로 확인한 id)
 * @param p_space  커플 공간
 * @param p_finish 다 그렸거나 그만뒀으면 true
 * @returns 한 줄. action =
 *   'start'  새 현황을 띄운다(token = start_token)
 *   'update' 떠 있는 현황을 고친다(token = update_token) — p_finish 면 끝내고 토큰을 비운다
 *   'wait'   방금 띄웠고 아직 고칠 토큰이 안 왔다
 *   'none'   상대가 없거나, 받을 iPhone 이 없거나, 알림을 껐다
 */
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
  if d.user_id is null then
    return query select 'none', null::text, null::text, null::text, null::uuid;
    return;
  end if;
  select coalesce(u.nickname, '') into v_name from public.users u where u.id = p_sender;

  -- 떠 있는 현황 — 시스템이 8시간이면 끝내므로 그보다 오래된 토큰은 버린다
  if d.update_token is not null and d.started_at > now() - interval '8 hours' then
    if p_finish then
      update public.live_drawing_devices x set finished_at = now(), update_token = null where x.user_id = v_partner;
    end if;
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
  if d.started_at > now() - interval '30 seconds' and coalesce(d.finished_at < d.started_at, true) then
    return query select 'wait', null::text, v_name, v_locale, v_partner;
    return;
  end if;
  update public.live_drawing_devices x set started_at = now(), finished_at = null, update_token = null where x.user_id = v_partner;
  return query select 'start', d.start_token, v_name, v_locale, v_partner;
end;
$$;
revoke execute on function public.live_drawing_target(uuid, uuid, boolean) from public, anon, authenticated;
grant execute on function public.live_drawing_target(uuid, uuid, boolean) to service_role;
