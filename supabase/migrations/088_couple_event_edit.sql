-- ════════════════════════════════════════════════════════════════════════════
-- 088 커플 일정 — 둘 다 고치고 지울 수 있게(2.0 · LEAD 12-21 «둘 다 고치고 지움»)
--
-- 배경: events 의 UPDATE·DELETE 정책은 넣은 사람만(또는 editable_by_members 로 켠 일정만 수정).
-- 하는 일
--   1) 연결 중인 커플 공간에 공유된 일정은 그 커플 둘 다 UPDATE·DELETE
--      («나만 보기» = 공유 행이 없음 → 상대는 보지도 고치지도 못한다. 연결을 끊으면 다시 넣은 사람만)
--   2) 일정의 주인(user_id)은 앱에서 바꿀 수 없다(계정 합치기는 서버 함수라 그대로 된다)
--   3) 알림의 «누가» = 넣은 사람이 아니라 방금 바꾼 사람. 삭제 알림에 제목이 들어간다
-- 공유 켜고 끄기(event_shares)는 그대로 넣은 사람만.
-- 되돌리기: 맨 아래 주석.
-- ════════════════════════════════════════════════════════════════════════════

-- ── 1) 둘 다 수정·삭제 ───────────────────────────────────────────────────────

create or replace function public.can_edit_couple_event(p_event uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.event_shares es
    where es.event_id = p_event
      and public.is_active_couple_member(es.space_id)
  );
$$;

comment on function public.can_edit_couple_event(uuid)
  is '이 일정이 내가 속한 «연결 중» 커플 공간에 공유돼 있나(088 · 12-21). events 정책에서 쓴다.';

revoke execute on function public.can_edit_couple_event(uuid) from public, anon;
grant  execute on function public.can_edit_couple_event(uuid) to authenticated;

drop policy if exists events_update_couple on public.events;
create policy events_update_couple on public.events
  for update to authenticated
  using (public.can_edit_couple_event(id))
  with check (public.can_edit_couple_event(id));

drop policy if exists events_delete_couple on public.events;
create policy events_delete_couple on public.events
  for delete to authenticated
  using (public.can_edit_couple_event(id));

-- ── 2) 주인 바꾸기 막기 ──────────────────────────────────────────────────────

create or replace function public.guard_event_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- 앱 권한(authenticated·anon)으로 온 변경만 막는다. 서버 함수(계정 합치기)는 소유자 권한이라 통과한다
  if new.user_id is distinct from old.user_id
     and current_user in ('authenticated', 'anon') then
    raise exception 'event_owner_protected' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists events_guard_owner on public.events;
create trigger events_guard_owner
  before update of user_id on public.events
  for each row execute function public.guard_event_owner();

-- ── 3) 알림의 «누가» ─────────────────────────────────────────────────────────

-- 수정: 바꾼 사람(로그인 사용자)을 «누가»로. 서버 작업(구글 가져오기 등)은 전처럼 넣은 사람
create or replace function public.trg_events_updated()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_share      record;
  v_actor      uuid := coalesce((select auth.uid()), new.user_id);
  v_actor_nick text;
begin
  -- 제목·때·장소가 그대로면 알리지 않는다
  if new.title       is not distinct from old.title
     and new.start_at  is not distinct from old.start_at
     and new.end_at    is not distinct from old.end_at
     and new.location  is not distinct from old.location
  then
    return new;
  end if;

  select nickname into v_actor_nick from public.users where id = v_actor;

  for v_share in select space_id from public.event_shares where event_id = new.id loop
    perform public.enqueue_space_activity_notifications(
      v_share.space_id, new.id, v_actor, 'event_updated',
      jsonb_build_object(
        'title',          new.title,
        'start_at',       new.start_at,
        'actor_nickname', coalesce(v_actor_nick, '멤버')
      )
    );
  end loop;

  return new;
end;
$$;

-- 삭제: 지우기 직전에 알린다 — 지운 뒤에는 공유 행도 함께 사라져 제목을 알 수 없다.
-- 사람이 지운 것만(탈퇴·정리처럼 서버가 지우면 알리지 않는다)
create or replace function public.trg_events_deleted()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_share      record;
  v_actor      uuid := (select auth.uid());
  v_actor_nick text;
begin
  if v_actor is null then
    return old;
  end if;

  select nickname into v_actor_nick from public.users where id = v_actor;

  for v_share in select space_id from public.event_shares where event_id = old.id loop
    perform public.enqueue_space_activity_notifications(
      v_share.space_id, old.id, v_actor, 'event_deleted',
      jsonb_build_object(
        'title',          old.title,
        'start_at',       old.start_at,
        'actor_nickname', coalesce(v_actor_nick, '멤버')
      )
    );
  end loop;

  return old;
end;
$$;

revoke execute on function public.trg_events_deleted() from public, anon, authenticated;

drop trigger if exists events_before_delete_notify on public.events;
create trigger events_before_delete_notify
  before delete on public.events
  for each row execute function public.trg_events_deleted();

-- 공유 끄기: 일정이 지워지면서 따라 사라진 공유 행은 위에서 이미 알렸으니 건너뛴다
create or replace function public.trg_event_shares_deleted()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event      record;
  v_actor_nick text;
begin
  select e.id, e.user_id, e.title, e.start_at into v_event
    from public.events e where e.id = old.event_id;
  if not found then
    return old;
  end if;

  select u.nickname into v_actor_nick from public.users u where u.id = v_event.user_id;

  perform public.enqueue_space_activity_notifications(
    old.space_id, old.event_id, v_event.user_id, 'event_deleted',
    jsonb_build_object(
      'title',          v_event.title,
      'start_at',       v_event.start_at,
      'actor_nickname', coalesce(v_actor_nick, '멤버')
    )
  );

  return old;
end;
$$;

-- ── 되돌리기 ──────────────────────────────────────────────────────────────────
-- drop policy if exists events_update_couple on public.events;
-- drop policy if exists events_delete_couple on public.events;
-- drop trigger if exists events_guard_owner on public.events;
-- drop trigger if exists events_before_delete_notify on public.events;
-- drop function if exists public.can_edit_couple_event(uuid);
-- drop function if exists public.guard_event_owner();
-- drop function if exists public.trg_events_deleted();
-- trg_events_updated · trg_event_shares_deleted 는 021 의 본문으로 다시 만든다.
