-- ============================================================================
-- 111 — 상대가 넣은 일정은 «바꾸자고 묻고», 상대가 좋다고 해야 바뀐다 (2026-12-31)
--
--   1. couple_event_changes : 바꾸기·지우기 요청. 앱은 직접 읽고 쓰지 못한다(아래 함수로만)
--   2. couple_event_changes_list · send_ · answer_ · cancel_ · clear_couple_event_change
--   3. 알림 종류 'couple_event_change'(요청) · 'couple_event_change_answer'(답) · 'couple_call'(112 부르기)
-- 🔴 적용 순서: dispatch-notifications 배포 → 이 파일 → 112 → 앱(OTA·웹) → 113(서버에서 직접 고치기 막기).
--    113 을 앱보다 먼저 하면 옛 앱에서 상대 일정 고치기가 오류로만 보인다.
-- 시험: supabase/tests/111_event_change_consent_test.sql
-- 되돌리기: 파일 맨 아래 주석.
-- ============================================================================
set local lock_timeout = '5s';

-- ── 1. 바꾸기 요청 ─────────────────────────────────────────────────────────────
create table if not exists public.couple_event_changes (
  id          uuid primary key default gen_random_uuid(),
  space_id    uuid not null references public.spaces(id) on delete cascade,
  event_id    uuid references public.events(id) on delete set null, -- 지우기를 수락하면 null
  sender_id   uuid not null references public.users(id) on delete cascade,
  kind        text not null check (kind in ('edit', 'delete')),
  title       text not null,                 -- 물을 때의 제목(일정이 지워진 뒤에도 답을 보여 주려고)
  patch       jsonb not null default '{}',   -- 바꿀 칸만(events 칸 이름)
  status      text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  reason      text check (char_length(reason) between 1 and 200),
  created_at  timestamptz not null default now()
);
comment on table public.couple_event_changes is '상대가 넣은 일정을 바꾸자는 요청 — 서버 함수만 읽고 쓴다. 보낸 사람이 답을 확인하면 지운다.';
create index if not exists couple_event_changes_space_idx on public.couple_event_changes (space_id, created_at);
create index if not exists couple_event_changes_sender_idx on public.couple_event_changes (sender_id);
create index if not exists couple_event_changes_event_idx on public.couple_event_changes (event_id) where event_id is not null;

-- 정책을 만들지 않는다 = 앱은 못 읽는다
alter table public.couple_event_changes enable row level security;
revoke all on table public.couple_event_changes from public, anon, authenticated;


-- ── 2. 알림 종류 ───────────────────────────────────────────────────────────────
alter table public.notifications_queue drop constraint if exists notifications_queue_type_check;
alter table public.notifications_queue add constraint notifications_queue_type_check
  check (type in ('event_added', 'event_updated', 'event_deleted', 'message_received', 'couple_nudge', 'couple_ended',
                  'couple_drawing', 'couple_location_digest', 'couple_join_request', 'couple_join_approved', 'couple_mood',
                  'couple_draw_call', 'couple_letter', 'couple_answer', 'couple_photo',
                  'couple_date_request', 'couple_date_answer',
                  'couple_event_change', 'couple_event_change_answer', 'couple_call'));

drop trigger if exists couple_dispatch_now on public.notifications_queue;
create trigger couple_dispatch_now
  after insert on public.notifications_queue
  for each row
  when (new.type in ('couple_nudge', 'couple_ended', 'couple_drawing', 'couple_mood', 'couple_draw_call', 'couple_letter',
                     'couple_answer', 'couple_photo', 'couple_date_request', 'couple_date_answer',
                     'couple_event_change', 'couple_event_change_answer', 'couple_call'))
  execute function public.trg_dispatch_couple_now();


-- ── 3. 읽기 · 묻기 · 답하기 · 거두기 ───────────────────────────────────────────
/** 바꿀 수 있는 칸만 남긴다 — 넣은 사람·공유·바깥 달력 연결 같은 칸은 요청에 실어도 버린다 */
create or replace function public._event_change_fields(p jsonb)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(x.key, x.value), '{}'::jsonb)
    from jsonb_each(p) x
   where x.key in ('title', 'description', 'location', 'start_at', 'end_at', 'all_day',
                   'repeat_type', 'repeat_weekdays', 'color');
$$;
revoke all on function public._event_change_fields(jsonb) from public, anon, authenticated;

/**
 * 아직 볼 것이 남은 요청 — 답을 기다리는 것(둘 다) + 내가 물어서 답이 온 것. 30일이 지난 것은 뺀다.
 * 일정이 지워졌거나 상대가 «나만 보기»로 바꾼 것은 답할 것이 없어 뺀다.
 *
 * @returns now_values = 지금 일정의 값(답을 기다리는 것만) — 화면이 «지금 → 바꿀 것»으로 보여 준다
 * @raises not_member(42501)
 */
create or replace function public.couple_event_changes_list(p_space uuid)
returns table (id uuid, mine boolean, kind text, event_id uuid, title text, patch jsonb, now_values jsonb, status text, reason text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not public.is_active_couple_member(p_space) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  return query
  select c.id, c.sender_id = v_uid, c.kind, c.event_id, c.title, c.patch,
         case when c.status = 'pending' then public._event_change_fields(to_jsonb(e)) end, c.status, c.reason
    from public.couple_event_changes c
    left join public.events e on e.id = c.event_id
   where c.space_id = p_space and c.created_at > now() - interval '30 days'
     and case when c.status = 'pending'
              then exists (select 1 from public.event_shares s where s.event_id = c.event_id and s.space_id = p_space)
              else c.sender_id = v_uid end
   order by c.created_at;
end;
$$;

/**
 * 상대가 넣은 일정을 바꾸자고(지우자고) 묻는다. 상대에게 알림이 간다. 같은 일정에 먼저 물은 것은 새것으로 바뀐다.
 *
 * @param p_kind  'edit' · 'delete'
 * @param p_patch 바꿀 칸만(events 칸 이름). 지우기면 쓰지 않는다
 * @raises not_member(42501) · gone(지워졌거나 안 보이는 일정) · own(내 일정은 물을 필요가 없다) · bad_change · limit(하루 20번)
 */
create or replace function public.send_couple_event_change(p_space uuid, p_event uuid, p_kind text, p_patch jsonb default '{}')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_event public.events%rowtype;
  v_new   public.events%rowtype;
  v_patch jsonb := '{}';
begin
  if v_uid is null or not public.is_active_couple_member(p_space) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  select e.* into v_event from public.events e
   where e.id = p_event
     and exists (select 1 from public.event_shares s where s.event_id = e.id and s.space_id = p_space)
     and exists (select 1 from public.space_members m where m.space_id = p_space and m.user_id = e.user_id);
  if not found then
    raise exception 'gone' using errcode = 'P0001';
  end if;
  if v_event.user_id = v_uid then
    raise exception 'own' using errcode = 'P0001';
  end if;

  if p_kind = 'edit' then
    if jsonb_typeof(p_patch) is distinct from 'object' or pg_column_size(p_patch) > 16000 then
      raise exception 'bad_change' using errcode = 'P0001';
    end if;
    v_patch := public._event_change_fields(p_patch);
    -- 수락할 때 터지지 않게 미리 입혀 본다(모양이 틀리면 여기서 오류). 나머지 칸은 events 의 check 가 수락 때 본다
    v_new := jsonb_populate_record(v_event, v_patch);
    -- 때(시작·끝·하루 종일)와 반복(종류·요일)은 한 벌로만 받는다 — 답하는 화면이 벌마다 한 줄로 보여 주므로, 일부만 오면 안 보인 채 바뀐다
    if v_patch = '{}'::jsonb
       or (v_patch ?| array['start_at', 'end_at', 'all_day'] and not v_patch ?& array['start_at', 'end_at', 'all_day'])
       or (v_patch ?| array['repeat_type', 'repeat_weekdays'] and not v_patch ?& array['repeat_type', 'repeat_weekdays'])
       or coalesce(char_length(btrim(v_new.title)), 0) not between 1 and 255
       or v_new.start_at is null or v_new.end_at is null or v_new.all_day is null or v_new.repeat_type is null
       or v_new.end_at < v_new.start_at
       or not isfinite(v_new.start_at) or not isfinite(v_new.end_at)
       or coalesce(v_new.color, '#000000') !~ '^#[0-9A-Fa-f]{6}$'
       or not coalesce(v_new.repeat_weekdays, '{}') <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]
       or coalesce(array_length(v_new.repeat_weekdays, 1), 0) > 7 then
      raise exception 'bad_change' using errcode = 'P0001';
    end if;
    -- 서버가 읽은 값으로 적어 둔다 — 화면이 보여 주는 것과 바뀌는 것이 늘 같게
    select jsonb_object_agg(k, to_jsonb(v_new) -> k) into v_patch from jsonb_object_keys(v_patch) k;
  elsif p_kind is distinct from 'delete' then
    raise exception 'bad_change' using errcode = 'P0001';
  end if;

  -- 두 기기에서 한꺼번에 보내도 하루 상한을 넘지 않는다. 거두면 줄이 지워지므로 알림 수로 센다
  perform pg_advisory_xact_lock(hashtextextended('couple_event_change:' || v_uid::text, 0));
  if (select count(*) from public.notifications_queue q
       where q.actor_user_id = v_uid and q.type = 'couple_event_change' and q.created_at > now() - interval '1 day') >= 20 then
    raise exception 'limit' using errcode = 'P0001';
  end if;

  -- 같은 일정에 먼저 물은 것과, 아무도 안 보는 오래된 것은 이때 치운다
  delete from public.couple_event_changes c
   where c.sender_id = v_uid and (c.event_id = p_event or c.created_at <= now() - interval '30 days'
                                  or (c.event_id is null and c.status = 'pending'));
  insert into public.couple_event_changes (space_id, event_id, sender_id, kind, title, patch)
  values (p_space, p_event, v_uid, p_kind, v_event.title, v_patch);

  insert into public.notifications_queue (space_id, recipient_user_id, actor_user_id, event_id, type, payload)
  select p_space, v_event.user_id, v_uid, p_event, 'couple_event_change',
         jsonb_build_object('actor_nickname', coalesce(u.nickname, ''), 'title', v_event.title, 'kind', p_kind)
    from public.users u where u.id = v_uid;
end;
$$;

/**
 * 내 일정을 바꾸자는 요청에 답한다. 좋다고 하면 물어본 칸만 바뀐다(그사이 내가 고친 다른 칸은 그대로).
 *
 * @param p_reason 안 되는 이유(비워도 된다). 좋다고 할 때는 쓰지 않는다
 * @raises gone — 그사이 거뒀거나, 이미 답했거나, 일정이 없어졌거나, 내가 답할 요청이 아니다
 */
create or replace function public.answer_couple_event_change(p_id uuid, p_ok boolean, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_req    public.couple_event_changes%rowtype;
  v_event  public.events%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason, ''), E' \t\r\n'), '');
begin
  -- 줄을 잠근다 — 두 번 눌러도, 상대가 같은 때 거둬도 한 번만 된다
  select * into v_req from public.couple_event_changes c where c.id = p_id for update;
  if v_uid is null or p_ok is null or not found or v_req.status <> 'pending'
     or not public.is_active_couple_member(v_req.space_id) then
    raise exception 'gone' using errcode = 'P0001';
  end if;
  select e.* into v_event from public.events e
   where e.id = v_req.event_id and e.user_id = v_uid
     and exists (select 1 from public.event_shares s where s.event_id = e.id and s.space_id = v_req.space_id)
     for update;
  if not found then
    raise exception 'gone' using errcode = 'P0001';
  end if;

  update public.couple_event_changes c
     set status = case when p_ok then 'accepted' else 'declined' end,
         reason = case when p_ok then null else v_reason end
   where c.id = p_id;

  if p_ok and v_req.kind = 'delete' then
    delete from public.events e where e.id = v_event.id;
  elsif p_ok then
    v_event := jsonb_populate_record(v_event, v_req.patch);
    -- 시작·끝은 늘 함께 온다(send 가 한 벌로만 받는다) — 끝만 어긋날 일이 없다
    update public.events e
       set title = btrim(v_event.title), description = v_event.description, location = v_event.location,
           start_at = v_event.start_at, end_at = v_event.end_at, all_day = v_event.all_day,
           repeat_type = v_event.repeat_type, repeat_weekdays = v_event.repeat_weekdays,
           color = v_event.color
     where e.id = v_event.id;
  end if;
  -- 일정 방아쇠가 넣는 «일정을 바꿨어요·지웠어요»는 바로 아래 답 알림과 겹쳐 뺀다(이 처리에서 생긴 것만)
  if p_ok then
    delete from public.notifications_queue q
     where q.actor_user_id = v_uid and q.recipient_user_id = v_req.sender_id
       and q.type in ('event_updated', 'event_deleted') and q.created_at = now();
  end if;

  -- 이유는 알림에 싣지 않는다(잠금화면에 보인다) — 있다는 것만 알린다
  insert into public.notifications_queue (space_id, recipient_user_id, actor_user_id, event_id, type, payload)
  select v_req.space_id, v_req.sender_id, v_uid, case when p_ok and v_req.kind = 'delete' then null else v_event.id end,
         'couple_event_change_answer',
         jsonb_build_object('actor_nickname', coalesce(u.nickname, ''), 'title', v_req.title, 'kind', v_req.kind,
                            'ok', p_ok, 'has_reason', not p_ok and v_reason is not null)
    from public.users u where u.id = v_uid;
end;
$$;

/** 답이 오기 전에 내 요청을 거둔다. @returns 거뒀으면 true, 그사이 답이 왔거나 없으면 false */
create or replace function public.cancel_couple_event_change(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.couple_event_changes c
   where c.id = p_id and c.sender_id = (select auth.uid()) and c.status = 'pending';
  return found;
end;
$$;

/** 내 요청에 온 답을 확인했다 — 더 볼 것이 없어 지운다 */
create or replace function public.clear_couple_event_change(p_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.couple_event_changes c
   where c.id = p_id and c.sender_id = (select auth.uid()) and c.status <> 'pending';
$$;

revoke all on function public.couple_event_changes_list(uuid) from public, anon;
revoke all on function public.send_couple_event_change(uuid, uuid, text, jsonb) from public, anon;
revoke all on function public.answer_couple_event_change(uuid, boolean, text) from public, anon;
revoke all on function public.cancel_couple_event_change(uuid) from public, anon;
revoke all on function public.clear_couple_event_change(uuid) from public, anon;
grant execute on function public.couple_event_changes_list(uuid) to authenticated;
grant execute on function public.send_couple_event_change(uuid, uuid, text, jsonb) to authenticated;
grant execute on function public.answer_couple_event_change(uuid, boolean, text) to authenticated;
grant execute on function public.cancel_couple_event_change(uuid) to authenticated;
grant execute on function public.clear_couple_event_change(uuid) to authenticated;

-- ============================================================================
-- 되돌리기(113 을 먼저 되돌린다)
-- drop function if exists public.couple_event_changes_list(uuid), public.send_couple_event_change(uuid, uuid, text, jsonb),
--   public.answer_couple_event_change(uuid, boolean, text), public.cancel_couple_event_change(uuid),
--   public.clear_couple_event_change(uuid), public._event_change_fields(jsonb);
-- drop table if exists public.couple_event_changes;
-- delete from public.notifications_queue where type in ('couple_event_change', 'couple_event_change_answer', 'couple_call');
-- 알림 종류·즉시 발송 방아쇠는 109 본문으로 다시 만든다.
-- ============================================================================
