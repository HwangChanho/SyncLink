-- ============================================================================
-- 100 — 마음 날씨: 오늘 기분을 상대에게 (2026-12-25, docs/plans/2026-12-25-mood.md)
--
-- 추가만 한다(옛 앱은 이 표와 함수를 쓰지 않는다).
--   1. couple_moods : 사람마다 마지막 마음 하나(이력은 남기지 않는다)
--   2. set_couple_mood(space, mood) : 저장 + 상대에게 알림(10분에 한 번)
--   3. 알림 종류 'couple_mood' 허용 · 바로 보내기
-- 🔴 적용 순서: dispatch-notifications 배포 → 이 파일. 반대로 하면 함수가 모르는 종류를 만나 발송이 멈춘다.
-- 시험: supabase/tests/100_couple_mood_test.sql
-- 되돌리기: 파일 맨 아래 주석.
-- ============================================================================

-- ── 1. 마지막 마음 ─────────────────────────────────────────────────────────────
create table if not exists public.couple_moods (
  space_id    uuid not null references public.spaces(id) on delete cascade,
  user_id     uuid not null references public.users(id) on delete cascade,
  mood        text check (mood in ('sun', 'miss', 'cloud', 'rain', 'storm', 'moon')),  -- null = 지웠음(줄은 알림 간격 판정용으로 남는다)
  updated_at  timestamptz not null default now(),
  notified_at timestamptz,                                                             -- 마지막으로 상대에게 알린 시각
  primary key (space_id, user_id)
);
comment on table public.couple_moods is '마음 날씨 — 사람마다 마지막 하나. 쓰기는 set_couple_mood 만. 24시간 뒤 비우는 것은 앱이 한다.';
create index if not exists couple_moods_user_id_idx on public.couple_moods (user_id);

alter table public.couple_moods enable row level security;
revoke all on table public.couple_moods from public, anon, authenticated;
grant select on table public.couple_moods to authenticated;
drop policy if exists couple_moods_select on public.couple_moods;
create policy couple_moods_select on public.couple_moods
  for select to authenticated using (public.is_active_couple_member(space_id));


-- ── 2. 알림 종류 · 바로 보내기 ─────────────────────────────────────────────────
alter table public.notifications_queue drop constraint if exists notifications_queue_type_check;
alter table public.notifications_queue add constraint notifications_queue_type_check
  check (type = any (array['event_added', 'event_updated', 'event_deleted', 'message_received',
                           'couple_nudge', 'couple_ended', 'couple_drawing', 'couple_location_digest',
                           'couple_join_request', 'couple_join_approved', 'couple_mood']));

drop trigger if exists couple_dispatch_now on public.notifications_queue;
create trigger couple_dispatch_now
  after insert on public.notifications_queue
  for each row when (new.type in ('couple_nudge', 'couple_ended', 'couple_drawing', 'couple_mood'))
  execute function public.trg_dispatch_couple_now();


-- ── 3. 마음 바꾸기 ─────────────────────────────────────────────────────────────
/**
 * 내 마음을 바꾸고 상대에게 알린다. 알린 지 10분이 안 됐으면 화면 값만 바뀐다(고쳐 누르기·연달아 누르기).
 *
 * @param p_space 커플 공간 id
 * @param p_mood  마음 여섯 가지 중 하나, null = 지우기(알리지 않는다)
 * @raises not_member(42501) — 구성원이 아니거나 끊긴 연결 · check_violation — 모르는 마음
 */
create or replace function public.set_couple_mood(p_space uuid, p_mood text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := (select auth.uid());
  v_notify boolean;
begin
  if v_uid is null or not public.is_active_couple_member(p_space) then
    raise exception 'not_member' using errcode = '42501';
  end if;

  -- 한 문장으로 저장과 간격 판정을 끝낸다 — 두 기기에서 동시에 눌러도 알림은 하나다.
  insert into public.couple_moods as m (space_id, user_id, mood, notified_at)
  values (p_space, v_uid, p_mood, case when p_mood is not null then now() end)
  on conflict (space_id, user_id) do update
    set mood = excluded.mood,
        updated_at = now(),
        notified_at = case
          when excluded.mood is not null and (m.notified_at is null or m.notified_at < now() - interval '10 minutes')
          then now() else m.notified_at end
  -- now() 는 이 거래의 시각이라, 같으면 «방금 알리기로 한 것»이다
  returning m.mood is not null and m.notified_at is not distinct from now() into v_notify;

  if v_notify then
    insert into public.notifications_queue (space_id, recipient_user_id, actor_user_id, type, payload)
    select p_space, x.user_id, v_uid, 'couple_mood',
           jsonb_build_object('actor_nickname', coalesce(u.nickname, ''), 'mood', p_mood)
      from public.space_members x
      left join public.users u on u.id = v_uid
     where x.space_id = p_space and x.user_id <> v_uid;
  end if;
end;
$$;
revoke execute on function public.set_couple_mood(uuid, text) from public, anon;
grant  execute on function public.set_couple_mood(uuid, text) to authenticated;


-- ============================================================================
-- 되돌리기
-- drop function if exists public.set_couple_mood(uuid, text);
-- drop table if exists public.couple_moods;
-- delete from public.notifications_queue where type = 'couple_mood';
-- 알림 종류 제약은 096 번, couple_dispatch_now 는 092 번 본문으로 다시 만든다.
-- ============================================================================
