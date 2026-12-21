-- ============================================================================
-- 090 연결 끊기 · 다시 잇기 · 지난 기록 (2026-12-21 LEAD 결정)
--
-- 결정
--   - 끊으면 사진·답은 90일 보관 뒤 삭제. 그동안 내보내기만 된다. 상대에게 알린다.
--   - 내가 넣은 일정·할 일은 내 캘린더에 그대로 남고(나만 보임), 상대 것은 바로 빠진다.
--   - 같은 두 사람이 보관 기간 안에 다시 연결하면 그대로 돌아온다.
-- 하는 일
--   1) «보기» 규칙에 끊김을 넣는다 — 끊긴 공간에 공유된 상대 일정·할 일이 안 보인다(앱 코드 변경 없이 모든 화면에 적용)
--   2) 끊긴(또는 지워지는) 공간에는 일정 알림을 넣지 않는다
--   3) end_couple            : 끊기(앱)
--   4) accept_couple_invite  : 옛 상대면 새로 만들지 않고 옛 공간을 되살린다 · 혼자 넣은 일정·할 일도 옮긴다
--   5) my_ended_couples      : 보관 중인 지난 기록 목록(앱)
--   6) couple_archive        : 내보낼 내용(앱)
-- 90일 뒤 삭제는 사진 파일까지 지워야 해서 Edge Function purge-ended-couples 가 한다(091 이 매일 부른다).
-- 🔴 먼저 dispatch-notifications 를 배포할 것 — 옛 함수는 'couple_ended' 를 몰라 그 줄에서 전체 알림이 멈춘다.
-- 되돌리기: 맨 아래 주석.
-- ============================================================================


-- ── 1. 보기 규칙 ───────────────────────────────────────────────────────────────
/**
 * 내가 속한 공간 중 연결이 끊기지 않은 것(그룹 공간은 늘 포함).
 * @returns 공간 id 들
 * 주의: 정책 안에서 `in (select …)` 로 써야 행마다가 아니라 문장마다 한 번만 계산된다.
 */
create or replace function public.my_open_space_ids()
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select m.space_id
  from public.space_members m
  join public.spaces s on s.id = m.space_id
  where m.user_id = (select auth.uid())
    and s.couple_ended_at is null;
$$;
-- 아래 세 정책은 대상 역할이 public 이라 로그인 전(anon)에도 평가된다 → anon 도 실행할 수 있어야 한다(결과는 빈 목록)
revoke execute on function public.my_open_space_ids() from public;
grant  execute on function public.my_open_space_ids() to anon, authenticated, service_role;

-- 공유 행 자체를 감춘다 → 끊긴 뒤 내 일정은 «나만 보기»로 보이고, 공유 행을 보는 다른 정책(수정·보기)도 함께 막힌다.
-- 행은 지우지 않는다(다시 연결하면 그대로 돌아온다).
alter policy event_shares_select on public.event_shares
  using (space_id in (select public.my_open_space_ids()));

alter policy events_select_shared on public.events
  using (exists (
    select 1 from public.event_shares es
    where es.event_id = events.id
      and es.space_id in (select public.my_open_space_ids())
  ));

alter policy todos_select_shared on public.todos
  using (space_id is not null and space_id in (select public.my_open_space_ids()));


-- ── 2. 끊긴 공간에는 일정 알림을 넣지 않는다 ───────────────────────────────────
/**
 * 공간 활동 알림을 큐에 넣는다(받는 사람 = 행동한 사람을 뺀 구성원).
 * 090: spaces 를 함께 본다 — 끊긴 뒤 옛 일정을 고쳐도 전 상대에게 알리지 않고,
 *      공간을 지울 때 딸린 공유 행의 삭제 트리거가 이미 없는 공간에 큐를 넣어 삭제를 실패시키지 않는다.
 */
create or replace function public.enqueue_space_activity_notifications(
  p_space_id uuid, p_event_id uuid, p_actor_user_id uuid, p_type text, p_payload jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.notifications_queue (
    space_id, recipient_user_id, actor_user_id, event_id, type, payload
  )
  select p_space_id, sm.user_id, p_actor_user_id, p_event_id, p_type, p_payload
  from public.space_members sm
  join public.spaces s on s.id = sm.space_id and s.couple_ended_at is null
  join public.users u on u.id = sm.user_id
  where sm.space_id = p_space_id
    and sm.user_id <> coalesce(p_actor_user_id, '00000000-0000-0000-0000-000000000000'::uuid)
    and u.push_token is not null
    and coalesce(u.push_enabled, true) = true
    -- v1.2.1 — Space 채널별 알림 토글.
    and coalesce(sm.notifications_enabled, true) = true
    and coalesce((u.notification_preferences->>'space_activity')::boolean, true) = true;
end;
$$;

alter table public.notifications_queue drop constraint if exists notifications_queue_type_check;
alter table public.notifications_queue add constraint notifications_queue_type_check
  check (type = any (array['event_added', 'event_updated', 'event_deleted', 'message_received', 'couple_nudge', 'couple_ended']));


-- ── 3. 끊기 ────────────────────────────────────────────────────────────────────
/**
 * 연결을 끊는다 — 끊김 표시 · 위치 지우기 · 아직 안 보낸 알림 버리기 · 상대에게 알리기를 한 번에.
 *
 * @param p_space 내 커플 공간 id
 * @throws 42501 not_member(연결 중인 내 커플이 아님) · P0001 no_partner(아직 혼자)
 * 주의: 둘이 동시에 끊으면 먼저 온 쪽만 남는다(나중 쪽은 not_member — 화면은 다시 읽으면 된다).
 */
create or replace function public.end_couple(p_space uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := (select auth.uid());
  v_partner uuid;
  v_nick    text;
begin
  -- 동시에 누른 두 사람을 한 줄로 세운다
  perform 1 from public.spaces s where s.id = p_space for update;
  if v_uid is null or not public.is_active_couple_member(p_space) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  select m.user_id into v_partner
  from public.space_members m where m.space_id = p_space and m.user_id <> v_uid limit 1;
  if v_partner is null then
    raise exception 'no_partner' using errcode = 'P0001';
  end if;

  update public.spaces set couple_ended_at = now(), couple_ended_by = v_uid where id = p_space;

  -- 위치는 보관 대상이 아니다 — 바로 지운다
  delete from public.couple_locations where space_id = p_space;
  -- 끊은 뒤 «일정을 넣었어요»가 늦게 가지 않게
  delete from public.notifications_queue where space_id = p_space and sent_at is null;

  select u.nickname into v_nick from public.users u where u.id = v_uid;
  insert into public.notifications_queue (space_id, recipient_user_id, actor_user_id, type, payload)
    values (p_space, v_partner, v_uid, 'couple_ended', jsonb_build_object('actor_nickname', coalesce(v_nick, '')));
end;
$$;
revoke execute on function public.end_couple(uuid) from public, anon;
grant  execute on function public.end_couple(uuid) to authenticated;


-- ── 4. 수락 — 옛 상대면 되살리기 ───────────────────────────────────────────────
/**
 * 혼자 기다리던 커플 공간의 내용을 다른 커플 공간으로 옮기고 정리한다(accept_couple_invite 전용).
 *   - 옮김: 답(이미 있는 답은 받는 쪽 것을 지킨다) · 기념일 · 위치 줄 · 일정 공유 · 할 일
 *   - 못 옮김: 사진·그림(파일 경로가 공간 폴더에 묶여 있다 — 083) · 옛 앱의 메시지·투표
 *     → 이것이 남아 있으면 공간을 지우지 않고 «끊김»으로 보관한다(지난 기록에서 내보낼 수 있다)
 * @param p_from 비울 공간(구성원 한 명)
 * @param p_to   받을 공간
 */
create or replace function public._move_couple_records(p_from uuid, p_to uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.couple_answers f
  using public.couple_answers t
  where f.space_id = p_from and t.space_id = p_to
    and t.user_id = f.user_id and t.question_id = f.question_id;
  update public.couple_answers   set space_id = p_to where space_id = p_from;
  update public.anniversaries    set space_id = p_to where space_id = p_from;
  update public.couple_locations set space_id = p_to where space_id = p_from;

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
revoke all on function public._move_couple_records(uuid, uuid) from public, anon, authenticated;

/**
 * 커플 초대 수락(084 를 바꿈) — 검사 · 옛 상대면 되살리기 · 혼자 시작한 공간 정리 · 합류를 한 트랜잭션에서.
 *
 * @param p_code  초대 코드
 * @param p_color 내 구성원 색(#RRGGBB)
 * @returns 연결된 공간 id — 되살렸으면 초대받은 공간이 아니라 옛 공간의 id 다
 * @throws errcode P0001 + 키: invite_invalid · not_couple · couple_ended · invite_expired · invite_max_uses
 *         · already_member · couple_space_full · already_coupled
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
  v_count   integer;
  v_inviter uuid;
  v_target  uuid;
  v_solo    record;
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

  -- 3) 보낸 사람과 예전에 연결했던 공간이 아직 있으면 그 공간을 되살린다
  select m.user_id into v_inviter from public.space_members m where m.space_id = v_space.id limit 1;
  select s.id into v_target
  from public.spaces s
  where s.type = 'couple' and s.couple_ended_at is not null
    and exists (select 1 from public.space_members m where m.space_id = s.id and m.user_id = v_uid)
    and exists (select 1 from public.space_members m where m.space_id = s.id and m.user_id = v_inviter)
  order by s.couple_ended_at desc
  limit 1
  for update of s;

  if v_target is not null then
    update public.spaces
    set couple_ended_at = null, couple_ended_by = null,
        couple_started_on = coalesce(couple_started_on, v_space.couple_started_on)
    where id = v_target;
    -- 보낸 사람이 기다리던 공간은 옛 공간에 합친다
    perform public._move_couple_records(v_space.id, v_target);
  else
    v_target := v_space.id;
  end if;

  -- 4) 내가 혼자 시작해 둔 커플 공간 정리(보통 0개, 각자 시작을 눌렀으면 1개)
  for v_solo in
    select s.id, s.couple_started_on
    from public.space_members me
    join public.spaces s on s.id = me.space_id and s.type = 'couple' and s.couple_ended_at is null
    where me.user_id = v_uid
      and s.id <> v_target
      and (select count(*) from public.space_members x where x.space_id = s.id) = 1
  loop
    update public.spaces set couple_started_on = coalesce(couple_started_on, v_solo.couple_started_on)
    where id = v_target;
    perform public._move_couple_records(v_solo.id, v_target);
  end loop;

  -- 5) 새로 만난 상대면 합류(role 은 항상 member) + 사용 횟수 +1. 되살렸으면 이미 구성원이다
  if v_target = v_space.id then
    insert into public.space_members (space_id, user_id, role, color)
    values (v_target, v_uid, 'member', p_color);
    update public.spaces
    set invite_code_uses_count = coalesce(invite_code_uses_count, 0) + 1
    where id = v_target;
  end if;

  return v_target;
end;
$$;


-- ── 5. 지난 기록 목록 ──────────────────────────────────────────────────────────
/**
 * 보관 중인 내 지난 커플들(최근에 끊긴 것부터). 90일이 지난 것은 삭제 작업이 늦어도 보이지 않는다.
 * @returns ended_by = 'me' | 'partner' | null(상대가 탈퇴함) · partner_nickname 은 탈퇴했으면 null
 *          photo_count = 둘의 사진 수 · answer_count = 내가 답한 질문 수
 */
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
    and s.couple_ended_at > now() - interval '90 days'
  order by s.couple_ended_at desc;
$$;
revoke execute on function public.my_ended_couples() from public, anon;
grant  execute on function public.my_ended_couples() to authenticated;


-- ── 6. 내보낼 내용 ─────────────────────────────────────────────────────────────
/**
 * 커플 기록 한 묶음 — 연결 중에도(끊기 전에 먼저 내보내기) 끊긴 뒤에도 쓴다.
 *
 * @param p_space 커플 공간 id
 * @returns { partner, started_on, photos[{path,taken_on}], answers[{question{ko,en,ja,zh},mine,partner}],
 *            events[{title,start_at,end_at,all_day,location,memo,mine}] }
 *   - 상대 답은 내가 같은 질문에 답한 것만(083 과 같은 규칙)
 *   - 상대 일정은 끊긴 뒤 고친 것을 뺀다 — 끊은 다음의 생활은 상대에게 새지 않는다
 * @throws 42501 not_member
 */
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
revoke execute on function public.couple_archive(uuid) from public, anon;
grant  execute on function public.couple_archive(uuid) to authenticated;


-- ============================================================================
-- 되돌리기
-- drop function if exists public.couple_archive(uuid);
-- drop function if exists public.my_ended_couples();
-- drop function if exists public.end_couple(uuid);
-- (accept_couple_invite 는 084 본문으로 다시 만든 뒤) drop function if exists public._move_couple_records(uuid, uuid);
-- delete from public.notifications_queue where type = 'couple_ended';  뒤에 type 검사에서 'couple_ended' 를 뺀다(085 본문)
-- alter policy event_shares_select on public.event_shares
--   using (space_id in (select g.space_id from public.get_member_space_ids(auth.uid()) g(space_id)));
-- alter policy events_select_shared on public.events using (exists (select 1 from public.event_shares es
--   where es.event_id = events.id and es.space_id in (select g.space_id from public.get_member_space_ids(auth.uid()) g(space_id))));
-- alter policy todos_select_shared on public.todos using (space_id is not null and exists (select 1 from public.space_members
--   where space_members.space_id = todos.space_id and space_members.user_id = auth.uid()));
-- drop function if exists public.my_open_space_ids();
-- ============================================================================
