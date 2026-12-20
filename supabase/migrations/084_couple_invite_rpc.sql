-- ============================================================================
-- 084 — 커플 2.0 연결 흐름 RPC (2026-12-20, 계획서 단계 C)
--
-- 옛 앱(1.5.2)은 077 의 preview_space_by_invite_code·join_space_by_invite_code 를 그대로 쓴다 — 건드리지 않는다.
--   1. preview_couple_invite(code)  : 초대 받는 화면(«지우님이 불렀어요»)에 필요한 값 + 수락 가능 상태 하나
--   2. accept_couple_invite(code, color) : 검사 + 합류를 한 트랜잭션에서.
--      받는 사람이 «혼자 시작해 둔 커플 공간»이 있으면(두 사람이 각자 시작을 누른 경우)
--        - 먼저 남긴 답·기념일·위치 줄을 상대 공간으로 옮기고
--        - 그 공간에 다른 기록(일정 공유·할 일·메시지·투표·사진·손글씨)이 없으면 지우고, 있으면 보관(끊김 처리 = 90일)
--        - 상대 공간에 사귄 날이 없고 내 공간에 있으면 내 날짜를 쓴다
--   3. 연결 끊김 칸(couple_ended_at·couple_ended_by) 보호 — spaces_update_owner 정책이 owner 에게 모든 칸 수정을
--      허용하므로, 끊긴 연결을 owner 혼자 되살리지 못하게 트리거로 막는다(서버 함수만 바꿀 수 있다).
--
-- 시험: supabase/tests/084_couple_invite_rpc_test.sql (되돌림 트랜잭션).
-- 되돌리기: 파일 맨 아래 주석.
-- ============================================================================


-- ── 1. 초대 미리보기 ───────────────────────────────────────────────────────────
/**
 * 커플 초대 미리보기 — 받는 화면에 보여 줄 값과 «수락할 수 있나»를 한 번에 준다.
 *
 * @param p_code 초대 코드(대소문자·앞뒤 공백 무시)
 * @returns 0행 = 없는 코드. 1행:
 *          status — ok · self(내가 보낸 초대) · full(이미 둘) · already_coupled(나는 이미 다른 사람과 연결됨)
 *                   · ended(끊긴 연결) · expired · max_uses · not_couple(그룹 공간 초대 → 옛 화면으로)
 *          inviter_nickname·inviter_avatar_url — 공간을 만든 사람(가장 먼저 들어온 구성원)
 *          started_on — 사귄 날(없으면 null) · waiting_answers — 보낸 사람이 먼저 남긴 답 수(봉투 숫자)
 * 주의: 로그인 사용자만. 코드를 받은 사람에게 보낸 사람의 별명·사진을 보여 주는 것이 이 함수의 목적이다.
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
    when v_space.invite_code_expires_at is not null and v_space.invite_code_expires_at < now() then 'expired'
    when v_space.invite_code_max_uses is not null
         and coalesce(v_space.invite_code_uses_count, 0) >= v_space.invite_code_max_uses then 'max_uses'
    when exists (select 1 from public.space_members m where m.space_id = v_space.id and m.user_id = v_uid) then 'self'
    when v_count >= 2 then 'full'
    when exists (
      select 1
      from public.space_members me
      join public.spaces s on s.id = me.space_id and s.type = 'couple' and s.couple_ended_at is null
      where me.user_id = v_uid
        and (select count(*) from public.space_members x where x.space_id = s.id) >= 2
    ) then 'already_coupled'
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


-- ── 2. 초대 수락 ───────────────────────────────────────────────────────────────
/**
 * 커플 초대 수락 — 검사 · 혼자 시작해 둔 공간 정리 · 합류 · 사용 횟수 +1 을 한 트랜잭션에서.
 *
 * @param p_code  초대 코드
 * @param p_color 내 구성원 색(#RRGGBB) — 077 과 같이 앱이 계산해 넘긴다(형식은 space_members 검사가 본다)
 * @returns 합류한 공간 id
 * @throws errcode P0001 + 키: invite_invalid · not_couple · couple_ended · invite_expired · invite_max_uses
 *         · already_member · couple_space_full · already_coupled
 * 주의: 대상 공간을 FOR UPDATE 로 잠가 두 사람이 동시에 수락해도 셋이 되지 않게 한다.
 */
create or replace function public.accept_couple_invite(p_code text, p_color text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_space public.spaces%rowtype;
  v_count integer;
  v_solo  record;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;

  -- 1) 대상 공간을 찾아 잠근다
  select * into v_space from public.spaces s where s.invite_code = upper(btrim(p_code)) for update;
  if not found then
    raise exception 'invite_invalid' using errcode = 'P0001';
  end if;

  -- 2) 검사(미리보기와 같은 순서)
  if v_space.type::text <> 'couple' then
    raise exception 'not_couple' using errcode = 'P0001';
  end if;
  if v_space.couple_ended_at is not null then
    raise exception 'couple_ended' using errcode = 'P0001';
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
  select count(*) into v_count from public.space_members m where m.space_id = v_space.id;
  if v_count >= 2 then
    raise exception 'couple_space_full' using errcode = 'P0001';
  end if;
  if exists (
    select 1
    from public.space_members me
    join public.spaces s on s.id = me.space_id and s.type = 'couple' and s.couple_ended_at is null
    where me.user_id = v_uid
      and (select count(*) from public.space_members x where x.space_id = s.id) >= 2
  ) then
    raise exception 'already_coupled' using errcode = 'P0001';
  end if;

  -- 3) 내가 혼자 시작해 둔 커플 공간 정리(보통 0개, 각자 시작을 눌렀으면 1개)
  for v_solo in
    select s.id, s.couple_started_on
    from public.space_members me
    join public.spaces s on s.id = me.space_id and s.type = 'couple' and s.couple_ended_at is null
    where me.user_id = v_uid
      and s.id <> v_space.id
      and (select count(*) from public.space_members x where x.space_id = s.id) = 1
  loop
    -- 3-a) 먼저 남긴 답·기념일·위치 줄을 상대 공간으로(내가 아직 구성원이 아니므로 답 유일 제약과 겹치지 않는다)
    update public.couple_answers   set space_id = v_space.id where space_id = v_solo.id and user_id = v_uid;
    update public.anniversaries    set space_id = v_space.id where space_id = v_solo.id;
    update public.couple_locations set space_id = v_space.id where space_id = v_solo.id and user_id = v_uid;

    -- 3-b) 상대 공간에 사귄 날이 없으면 내 날짜를 쓴다
    if v_space.couple_started_on is null and v_solo.couple_started_on is not null then
      update public.spaces set couple_started_on = v_solo.couple_started_on where id = v_space.id;
      v_space.couple_started_on := v_solo.couple_started_on;
    end if;

    -- 3-c) 다른 기록이 없으면 지우고, 있으면 보관(끊김 처리 → 90일 뒤 정리 대상)
    if exists (select 1 from public.event_shares    t where t.space_id = v_solo.id)
       or exists (select 1 from public.todos         t where t.space_id = v_solo.id)
       or exists (select 1 from public.space_messages t where t.space_id = v_solo.id)
       or exists (select 1 from public.space_polls    t where t.space_id = v_solo.id)
       or exists (select 1 from public.couple_photos  t where t.space_id = v_solo.id)
       or exists (select 1 from public.couple_drawings t where t.space_id = v_solo.id) then
      update public.spaces set couple_ended_at = now(), couple_ended_by = v_uid where id = v_solo.id;
    else
      delete from public.spaces where id = v_solo.id;
    end if;
  end loop;

  -- 4) 합류(role 은 항상 member) + 사용 횟수 +1
  insert into public.space_members (space_id, user_id, role, color)
  values (v_space.id, v_uid, 'member', p_color);

  update public.spaces
  set invite_code_uses_count = coalesce(invite_code_uses_count, 0) + 1
  where id = v_space.id;

  return v_space.id;
end;
$$;

revoke all on function public.preview_couple_invite(text)      from public, anon;
revoke all on function public.accept_couple_invite(text, text) from public, anon;
grant execute on function public.preview_couple_invite(text)      to authenticated;
grant execute on function public.accept_couple_invite(text, text) to authenticated;


-- ── 3. 연결 끊김 칸 보호 ───────────────────────────────────────────────────────
/**
 * spaces 의 couple_ended_at·couple_ended_by 를 앱(authenticated)이 직접 바꾸지 못하게 한다.
 * SECURITY INVOKER — current_user 가 호출자다. 서버 함수(SECURITY DEFINER) 안에서는 함수 주인(postgres)이라 통과한다.
 */
create or replace function public.guard_couple_end_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (new.couple_ended_at is distinct from old.couple_ended_at
      or new.couple_ended_by is distinct from old.couple_ended_by)
     and current_user in ('authenticated', 'anon') then
    raise exception 'couple_end_columns_protected' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.guard_couple_end_columns() from public, anon, authenticated;

drop trigger if exists spaces_guard_couple_end on public.spaces;
create trigger spaces_guard_couple_end
  before update on public.spaces
  for each row execute function public.guard_couple_end_columns();


-- ============================================================================
-- 되돌리기
-- drop trigger if exists spaces_guard_couple_end on public.spaces;
-- drop function if exists public.guard_couple_end_columns();
-- drop function if exists public.accept_couple_invite(text, text);
-- drop function if exists public.preview_couple_invite(text);
-- ============================================================================
