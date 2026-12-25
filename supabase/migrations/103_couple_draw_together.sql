-- ============================================================================
-- 103 — 사진 위에 함께 그리기 (2026-12-25, docs/plans/2026-12-25-draw-together.md)
--
-- 추가만 한다(옛 앱은 photo_id 를 읽지도 쓰지도 않는다).
--   1. couple_drawings.photo_id : 그림의 바탕 사진(같은 공간의 사진만)
--   2. 실시간 통로 couple-draw:<공간 id> : 연결 중인 커플 두 사람만 듣고 말한다
--   3. call_couple_to_draw(space) : 상대에게 «같이 그려요» 알림(10분에 한 번)
-- 🔴 적용 순서: dispatch-notifications 배포 → 이 파일 → 앱. 거꾸로 하면 발송 함수가 모르는 종류를 만난다.
-- 시험: supabase/tests/103_couple_draw_together_test.sql
-- 되돌리기: 파일 맨 아래 주석.
-- ============================================================================

-- ── 1. 바탕 사진 ───────────────────────────────────────────────────────────────
-- (id, space_id) 로 묶어 다른 공간의 사진을 가리키지 못하게 한다
alter table public.couple_photos drop constraint if exists couple_photos_id_space_key cascade;  -- 다시 돌릴 때 아래 외래 키까지 함께 새로 만든다
alter table public.couple_photos add constraint couple_photos_id_space_key unique (id, space_id);

alter table public.couple_drawings add column if not exists photo_id uuid;
comment on column public.couple_drawings.photo_id is '바탕 사진(없으면 빈 종이). 사진을 지우면 비워지고 획은 남는다(103)';
alter table public.couple_drawings drop constraint if exists couple_drawings_photo_fkey;
alter table public.couple_drawings add constraint couple_drawings_photo_fkey
  foreign key (photo_id, space_id) references public.couple_photos (id, space_id) on delete set null (photo_id);
create index if not exists couple_drawings_photo_id_idx on public.couple_drawings (photo_id, space_id) where photo_id is not null;


-- ── 2. 실시간 통로 ─────────────────────────────────────────────────────────────
/**
 * 이 통로에 들어와도 되는가 — couple-draw:<공간 id> 이고, 그 커플이 연결 중이고, 내가 구성원일 때만.
 * @param p_topic 통로 이름
 */
create or replace function public.can_use_couple_draw_topic(p_topic text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  -- case 로 순서를 지킨다: 모양이 맞을 때만 uuid 로 바꾼다(아니면 오류가 난다)
  select case
    when p_topic ~ '^couple-draw:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      then public.is_active_couple_member(substr(p_topic, 13)::uuid)
    else false
  end;
$$;
revoke execute on function public.can_use_couple_draw_topic(text) from public, anon;
grant  execute on function public.can_use_couple_draw_topic(text) to authenticated;

drop policy if exists couple_draw_listen on realtime.messages;
create policy couple_draw_listen on realtime.messages
  for select to authenticated
  using (extension in ('broadcast', 'presence') and (select public.can_use_couple_draw_topic((select realtime.topic()))));

drop policy if exists couple_draw_speak on realtime.messages;
create policy couple_draw_speak on realtime.messages
  for insert to authenticated
  with check (extension in ('broadcast', 'presence') and (select public.can_use_couple_draw_topic((select realtime.topic()))));


-- ── 3. 부르기 ──────────────────────────────────────────────────────────────────
alter table public.notifications_queue drop constraint if exists notifications_queue_type_check;
alter table public.notifications_queue add constraint notifications_queue_type_check
  check (type = any (array['event_added', 'event_updated', 'event_deleted', 'message_received',
                           'couple_nudge', 'couple_ended', 'couple_drawing', 'couple_location_digest',
                           'couple_join_request', 'couple_join_approved', 'couple_mood', 'couple_draw_call']));

drop trigger if exists couple_dispatch_now on public.notifications_queue;
create trigger couple_dispatch_now
  after insert on public.notifications_queue
  for each row when (new.type in ('couple_nudge', 'couple_ended', 'couple_drawing', 'couple_mood', 'couple_draw_call'))
  execute function public.trg_dispatch_couple_now();

/**
 * 상대에게 «같이 그려요» 알림을 보낸다. 10분 안에 이미 불렀으면 조용히 넘어간다.
 *
 * @param p_space 커플 공간 id
 * @returns true = 알림을 넣었다 · false = 방금 불러서 넘어갔다
 * @raises not_member(42501) — 구성원이 아니거나 끊긴 연결
 */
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
                and q.created_at > now() - interval '10 minutes') then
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
revoke execute on function public.call_couple_to_draw(uuid) from public, anon;
grant  execute on function public.call_couple_to_draw(uuid) to authenticated;


-- ============================================================================
-- 되돌리기
-- drop policy if exists couple_draw_listen on realtime.messages;
-- drop policy if exists couple_draw_speak on realtime.messages;
-- drop function if exists public.can_use_couple_draw_topic(text);
-- drop function if exists public.call_couple_to_draw(uuid);
-- delete from public.notifications_queue where type = 'couple_draw_call';
-- 알림 종류 제약과 couple_dispatch_now 는 100 번 본문으로 다시 만든다.
-- alter table public.couple_drawings drop column if exists photo_id;
-- alter table public.couple_photos drop constraint if exists couple_photos_id_space_key;
-- ============================================================================
