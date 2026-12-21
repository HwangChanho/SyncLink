-- 095 실시간 위치 공유 — 동의·기록·알림 (2026-12-21 · 2.0 단계 L)
--
-- 표(couple_locations · couple_location_consents)는 083 에 있다. 여기서는 위치정보법이 요구하는 것을 서버가 지키게 한다.
-- 조문은 casenote.kr 에 실린 법(시행 2025-10-01)·시행령(시행 2026-02-10)을 읽었다. 국가법령정보센터 본문과는 아직 맞대 보지 않았다.
--   · 제16조 ② 수집·이용·제공사실 확인자료가 자동으로 기록·보존돼야 한다(위치 자체는 빼고) → couple_location_logs
--   · 제19조 ③④ · 시행령 제24조  상대에게 줄 때마다 본인에게 알린다. 따로 동의받으면 30일마다 모아서 → digest
--   · 제24조 ② 잠시 멈춤(기기가 새 위치를 보내지 않는다) · ③ 내역 열람 → couple_location_history
--   · 제24조 ④ 동의를 거두면 위치와 확인자료를 바로 지운다 → couple_location_stop
--   · 확인자료 보존 기간은 시행령에서 숫자를 찾지 못했다 → 6개월로 정하고 약관(public/location-terms.html)에 적는다
--
-- 위치를 쓰는 길은 아래 함수 넷뿐이다(표에 직접 쓰기는 막는다) — 동의 없이 올라가거나 기록 없이 바뀔 수 없게.
-- 시험: supabase/tests/095_couple_location_share_test.sql
-- 되돌리기: 파일 맨 아래 주석.
-- ============================================================================

-- ── 1. 표에 직접 쓰기 막기 ──────────────────────────────────────────────────────
drop policy if exists couple_locations_insert on public.couple_locations;
drop policy if exists couple_locations_update on public.couple_locations;
drop policy if exists couple_locations_delete on public.couple_locations;
revoke insert, update, delete, truncate on table public.couple_locations from authenticated;

drop policy if exists couple_location_consents_insert on public.couple_location_consents;
drop policy if exists couple_location_consents_update on public.couple_location_consents;
revoke insert, update, delete, truncate on table public.couple_location_consents from authenticated;


-- ── 2. 동의 — 살아 있는 동의는 사람마다 하나 ─────────────────────────────────────
alter table public.couple_location_consents
  add column if not exists digest      boolean not null default false,
  add column if not exists digested_at timestamptz;
comment on column public.couple_location_consents.digest is
  '상대에게 준 내역을 30일마다 모아서 받겠다는 별도 동의. false 면 보낼 때마다 그 휴대폰이 알린다.';
comment on column public.couple_location_consents.digested_at is '마지막으로 모아서 알린 때(없으면 동의한 때부터 센다)';
create unique index if not exists couple_location_consents_active_uidx
  on public.couple_location_consents (user_id) where revoked_at is null;

/** 위치 줄이 지워지면(끄기 · 연결 끊기 · 탈퇴) 동의도 끝난다 — 다음 상대에게 옛 동의가 이어지지 않게 */
create or replace function public.trg_couple_location_gone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.couple_location_consents set revoked_at = now() where user_id = old.user_id and revoked_at is null;
  return null;
end;
$$;
revoke execute on function public.trg_couple_location_gone() from public, anon, authenticated;
drop trigger if exists couple_locations_gone on public.couple_locations;
create trigger couple_locations_gone
  after delete on public.couple_locations
  for each row execute function public.trg_couple_location_gone();


-- ── 3. 확인자료(위치는 적지 않는다) ──────────────────────────────────────────────
create table if not exists public.couple_location_logs (
  id          bigint generated always as identity primary key,
  user_id     uuid not null references public.users(id) on delete cascade,   -- 위치의 주인(켠 사람)
  receiver_id uuid references public.users(id) on delete set null,           -- 제공받는 사람
  source      text not null default 'phone',                                 -- 얻은 길: 본인 휴대폰
  method      text not null default 'app',                                   -- 준 방법: 앱 화면
  provided_at timestamptz not null default now()
);
comment on table public.couple_location_logs is
  '위치정보 수집·이용·제공사실 확인자료(위치정보법 제16조 ②). 좌표는 담지 않는다. 6개월 뒤 지운다.';
create index if not exists couple_location_logs_user_idx     on public.couple_location_logs (user_id, provided_at desc);
create index if not exists couple_location_logs_receiver_idx on public.couple_location_logs (receiver_id);

alter table public.couple_location_logs enable row level security;
revoke all on table public.couple_location_logs from anon, authenticated;
grant select on table public.couple_location_logs to authenticated;
drop policy if exists couple_location_logs_select on public.couple_location_logs;
create policy couple_location_logs_select on public.couple_location_logs
  for select to authenticated
  using (user_id = (select auth.uid()));


-- ── 4. 켜기 · 보내기 · 끄기 ─────────────────────────────────────────────────────
/**
 * 위치 공유를 켠다(동의를 남긴다). 이미 켜져 있으면 동의만 새로 남긴다.
 * @param p_space  커플 공간
 * @param p_terms  동의한 약관 판(예: '2026-12-21')
 * @param p_digest 제공 내역을 30일마다 모아서 받겠다고 따로 동의했나
 */
create or replace function public.couple_location_start(p_space uuid, p_terms text, p_digest boolean)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not public.is_active_couple_member(p_space) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  update public.couple_location_consents set revoked_at = now() where user_id = v_uid and revoked_at is null;
  insert into public.couple_location_consents (user_id, terms_version, digest) values (v_uid, p_terms, p_digest);
  insert into public.couple_locations (user_id, space_id, sharing_enabled) values (v_uid, p_space, true)
  on conflict (user_id) do update set space_id = excluded.space_id, sharing_enabled = true;
end;
$$;

/**
 * 새 위치를 올린다. 마지막 위치만 남기고(이전 위치는 덮어쓴다) 상대에게 주었다는 기록을 한 줄 남긴다.
 * @param p_at 휴대폰이 위치를 잰 시각. 이미 있는 것보다 옛것이거나 10초 안에 또 온 것은 무시한다(기록이 끝없이 쌓이지 않게)
 * @returns false = 공유가 꺼져 있다(휴대폰은 위치 재기를 멈춘다)
 */
create or replace function public.couple_location_put(
  p_lat double precision, p_lng double precision, p_accuracy real, p_at timestamptz)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid   uuid := (select auth.uid());
  v_space uuid;
begin
  select l.space_id into v_space from public.couple_locations l
   where l.user_id = v_uid and l.sharing_enabled
     and exists (select 1 from public.couple_location_consents c where c.user_id = v_uid and c.revoked_at is null);
  if v_space is null or not public.is_active_couple_member(v_space) then
    return false;
  end if;

  -- 휴대폰 시계가 앞서 가도 앞날의 시각은 남기지 않는다(다음 위치가 «옛것»으로 버려지지 않게)
  update public.couple_locations
     set lat = p_lat, lng = p_lng, accuracy_m = p_accuracy, located_at = least(p_at, now())
   where user_id = v_uid and (located_at is null or located_at <= least(p_at, now()) - interval '10 seconds');
  if found then
    insert into public.couple_location_logs (user_id, receiver_id)
    select v_uid, (select m.user_id from public.space_members m where m.space_id = v_space and m.user_id <> v_uid limit 1);
  end if;
  return true;
end;
$$;

/** 위치 공유를 끈다 = 동의를 거둔다. 위치와 확인자료를 바로 지운다(동의한 때·거둔 때만 남는다). */
create or replace function public.couple_location_stop()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  delete from public.couple_location_logs where user_id = v_uid;
  delete from public.couple_locations where user_id = v_uid;   -- 동의는 트리거가 거둔다
end;
$$;

/** 제공 내역을 모아서 받을지(true) 보낼 때마다 받을지(false) 바꾼다. */
create or replace function public.couple_location_set_digest(p_digest boolean)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.couple_location_consents set digest = p_digest, digested_at = now()
   where user_id = (select auth.uid()) and revoked_at is null;
$$;

/**
 * 내 위치를 준 내역 — 날마다 한 줄(최근 것부터).
 * @param p_tz 하루를 가르는 시간대(예: 'Asia/Seoul')
 */
create or replace function public.couple_location_history(p_tz text)
returns table (day date, receiver text, times int, first_at timestamptz, last_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select (l.provided_at at time zone p_tz)::date, max(u.nickname), count(*)::int, min(l.provided_at), max(l.provided_at)
    from public.couple_location_logs l
    left join public.users u on u.id = l.receiver_id
   where l.user_id = (select auth.uid())
   group by 1, l.receiver_id
   order by 1 desc;
$$;

revoke execute on function public.couple_location_start(uuid, text, boolean)                                   from public, anon;
revoke execute on function public.couple_location_put(double precision, double precision, real, timestamptz)   from public, anon;
revoke execute on function public.couple_location_stop()                                                       from public, anon;
revoke execute on function public.couple_location_set_digest(boolean)                                          from public, anon;
revoke execute on function public.couple_location_history(text)                                                from public, anon;
grant execute on function public.couple_location_start(uuid, text, boolean)                                    to authenticated;
grant execute on function public.couple_location_put(double precision, double precision, real, timestamptz)    to authenticated;
grant execute on function public.couple_location_stop()                                                        to authenticated;
grant execute on function public.couple_location_set_digest(boolean)                                           to authenticated;
grant execute on function public.couple_location_history(text)                                                 to authenticated;


-- ── 5. 하루 한 번 — 모아서 알리기 · 오래된 기록 지우기 ─────────────────────────────
alter table public.notifications_queue drop constraint if exists notifications_queue_type_check;
alter table public.notifications_queue add constraint notifications_queue_type_check
  check (type = any (array['event_added', 'event_updated', 'event_deleted', 'message_received',
                           'couple_nudge', 'couple_ended', 'couple_drawing', 'couple_location_digest']));

/** 30일이 찬 사람에게 «몇 번 보냈는지» 알림을 넣고, 6개월 지난 확인자료를 지운다. */
create or replace function public.couple_location_daily()
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  with due as (
    select c.id, c.user_id, coalesce(c.digested_at, c.agreed_at) as since
      from public.couple_location_consents c
     where c.revoked_at is null and c.digest and coalesce(c.digested_at, c.agreed_at) <= now() - interval '30 days'
  ), counted as (
    select d.user_id, l.receiver_id, count(*)::int as times
      from due d join public.couple_location_logs l on l.user_id = d.user_id and l.provided_at > d.since
     group by d.user_id, l.receiver_id
  ), queued as (
    insert into public.notifications_queue (space_id, recipient_user_id, actor_user_id, type, payload)
    select loc.space_id, c.user_id, c.receiver_id, 'couple_location_digest',
           jsonb_build_object('actor_nickname', coalesce(u.nickname, ''), 'times', c.times)
      from counted c
      join public.couple_locations loc on loc.user_id = c.user_id
      left join public.users u on u.id = c.receiver_id
  )
  update public.couple_location_consents c set digested_at = now() from due where c.id = due.id;

  delete from public.couple_location_logs where provided_at < now() - interval '6 months';
end;
$$;
revoke execute on function public.couple_location_daily() from public, anon, authenticated;

-- 01:20 UTC = 오전 10:20 KST(알림이 잠을 깨우지 않는 시각)
select cron.schedule('couple-location-daily', '20 1 * * *', 'select public.couple_location_daily()');

-- ============================================================================
-- 되돌리기:
--   select cron.unschedule('couple-location-daily');
--   drop function public.couple_location_daily(), public.couple_location_history(text), public.couple_location_set_digest(boolean),
--     public.couple_location_stop(), public.couple_location_put(double precision, double precision, real, timestamptz),
--     public.couple_location_start(uuid, text, boolean);
--   drop trigger couple_locations_gone on public.couple_locations; drop function public.trg_couple_location_gone();
--   drop table public.couple_location_logs;
--   083 의 couple_locations·couple_location_consents 쓰기 정책과 권한, 092 의 notifications_queue_type_check 를 다시 만든다.
