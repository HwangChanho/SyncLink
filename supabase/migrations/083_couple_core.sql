-- ============================================================================
-- 083 — 커플 2.0 데이터: 추가만 (2026-12-20, 계획서 docs/plans/2026-12-20-couple-pivot.md 단계 B)
--
-- 옛 앱(1.5.2)이 그대로 동작하도록 «추가»만 담는다 — 기존 테이블·정책·함수는 지우거나 바꾸지 않는다.
--   1. spaces 칸 3개: 사귄 날(couple_started_on) · 연결 끊긴 시각/누가(couple_ended_at·couple_ended_by)
--      - 연결 끊김 = 90일 보관(LEAD 12-20). 끊긴 커플도 기록 «읽기·내보내기»는 되고 «새로 쓰기»는 막는다.
--   2. 판정 함수 3개(SECURITY DEFINER — 정책끼리 서로 부르는 재귀를 피한다, 011·019 번과 같은 이유)
--      - is_couple_member(space)        : 끊긴 커플 포함 구성원인가 → 읽기용
--      - is_active_couple_member(space) : 끊기지 않은 커플의 구성원인가 → 쓰기·위치용
--      - has_answered_couple_question   : 내가 이 질문에 답했나 → 상대 답 가림(둘 다 답해야 보임)
--   3. 오늘의 질문: couple_questions(4개 언어) · couple_answers(내가 답한 뒤에만 상대 답이 보임)
--   4. 사진·손글씨: couple_photos · couple_drawings + 비공개 버킷 couple-media(<space>/photos|drawings/…)
--   5. 위치: couple_locations(사람마다 최근 위치 한 줄) — 한 명만 켜도 상대에게 보임(LEAD 12-20),
--      «멈춤»은 서버에 두지 않는다(상대에게 멈춤 사실이 새지 않게 — 기기가 올리기만 멈춘다)
--      · 위치 약관 동의 기록 couple_location_consents
--      ⚠️ 위치 기록(이력)을 남길지는 위치정보법 확인 뒤 결정(계획서 단계 L-1) — 지금은 최근 위치만.
--   6. Pro 공유: couple_effective_plan(user) — 본인 또는 «끊기지 않은 커플 상대»가 pro 면 'pro'
--   7. 실시간 발행에 답·손글씨·위치 추가(상대 화면이 바로 바뀌게)
--
-- 여기 넣지 않은 것: «사용자당 커플 1개» 제약 — 옛 앱이 커플 공간을 기본값으로 만들므로(create.tsx:50)
--   지금 걸면 1.5.2 사용자의 공간 만들기가 막힐 수 있다 → 2.0 출시 때 별도 마이그레이션으로 건다.
--
-- 시험: supabase/tests/083_couple_core_rls_test.sql (마이그레이션 + RLS 시험을 한 트랜잭션에서 돌리고
--   끝에서 일부러 예외를 내 전부 되돌린다 — 운영 DB 에 흔적을 남기지 않고 결과만 받는다).
-- 되돌리기: 파일 맨 아래 주석.
-- ============================================================================


-- ── 1. spaces 칸 ──────────────────────────────────────────────────────────────
-- 옛 앱은 spaces 를 select * 로 읽어도 모르는 칸을 무시한다.
alter table public.spaces add column if not exists couple_started_on date;
alter table public.spaces add column if not exists couple_ended_at  timestamptz;
alter table public.spaces add column if not exists couple_ended_by  uuid references public.users(id) on delete set null;

comment on column public.spaces.couple_started_on is '커플: 사귄 날(D+N 기준). 그룹 공간은 null.';
comment on column public.spaces.couple_ended_at   is '커플: 연결이 끊긴 시각. null = 연결 중. 끊긴 뒤 90일 보관 후 삭제(LEAD 12-20).';
comment on column public.spaces.couple_ended_by   is '커플: 연결을 끊은 사람.';


-- ── 2-a. 구성원 판정 함수 ───────────────────────────────────────────────────────
-- 정책 안에서 space_members·spaces 를 직접 읽으면 그 테이블들의 정책이 다시 돌아 재귀·성능 문제가 난다.
-- SECURITY DEFINER 로 RLS 를 건너뛰되, 몸통에서 반드시 호출자(auth.uid())만 본다.

/**
 * 호출자가 이 커플 공간의 구성원인가(연결이 끊긴 커플 포함 — 90일 보관 동안 읽기·내보내기용).
 * @param p_space 공간 id
 * @returns 구성원이면 true. 그룹 공간이면 false.
 */
create or replace function public.is_couple_member(p_space uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.space_members m
    join public.spaces s on s.id = m.space_id
    where m.space_id = p_space
      and m.user_id = (select auth.uid())
      and s.type = 'couple'
  );
$$;

/**
 * 호출자가 «연결 중인» 커플 공간의 구성원인가 — 새로 쓰기(답·사진·손글씨)와 위치 보기에 쓴다.
 * @param p_space 공간 id
 * @returns 연결 중인 커플의 구성원이면 true.
 */
create or replace function public.is_active_couple_member(p_space uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.space_members m
    join public.spaces s on s.id = m.space_id
    where m.space_id = p_space
      and m.user_id = (select auth.uid())
      and s.type = 'couple'
      and s.couple_ended_at is null
  );
$$;

revoke execute on function public.is_couple_member(uuid)        from public, anon;
revoke execute on function public.is_active_couple_member(uuid) from public, anon;
grant  execute on function public.is_couple_member(uuid)        to authenticated;
grant  execute on function public.is_active_couple_member(uuid) to authenticated;


-- ── 3. 오늘의 질문 ─────────────────────────────────────────────────────────────
-- 질문 본문은 운영자가 넣는다(쓰기 정책 없음 = service_role 만). 번역 전 언어는 null → 앱이 한국어로 대신 보여 준다.
create table if not exists public.couple_questions (
  id         smallint primary key,                 -- 순번(1, 2, 3 …) — 질문이 나오는 순서
  body_ko    text not null check (char_length(body_ko) between 1 and 200),
  body_en    text check (char_length(body_en) between 1 and 300),
  body_ja    text check (char_length(body_ja) between 1 and 200),
  body_zh    text check (char_length(body_zh) between 1 and 200),
  created_at timestamptz not null default now()
);
comment on table public.couple_questions is '오늘의 질문 본문(4개 언어). 순서 = id.';

create table if not exists public.couple_answers (
  id          uuid primary key default gen_random_uuid(),
  space_id    uuid not null references public.spaces(id) on delete cascade,
  question_id smallint not null references public.couple_questions(id) on delete restrict,
  user_id     uuid not null references public.users(id) on delete cascade,
  body        text not null check (char_length(body) between 1 and 2000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (space_id, question_id, user_id)          -- 한 사람은 한 질문에 답 하나
);
comment on table public.couple_answers is '오늘의 질문 답. 상대 답은 내가 같은 질문에 답한 뒤에만 보인다(RLS).';
create index if not exists couple_answers_user_id_idx on public.couple_answers (user_id);

/**
 * 호출자가 이 공간에서 이 질문에 이미 답했나 — 상대 답 공개 판정.
 * couple_answers 정책 안에서 couple_answers 를 다시 읽으면 재귀 오류가 나므로 SECURITY DEFINER 로 뺀다.
 * @param p_space    공간 id
 * @param p_question 질문 id
 * @returns 답했으면 true.
 */
create or replace function public.has_answered_couple_question(p_space uuid, p_question smallint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.couple_answers a
    where a.space_id = p_space
      and a.question_id = p_question
      and a.user_id = (select auth.uid())
  );
$$;
revoke execute on function public.has_answered_couple_question(uuid, smallint) from public, anon;
grant  execute on function public.has_answered_couple_question(uuid, smallint) to authenticated;

drop trigger if exists couple_answers_updated_at on public.couple_answers;
create trigger couple_answers_updated_at
  before update on public.couple_answers
  for each row execute function public.update_updated_at_column();

alter table public.couple_questions enable row level security;
alter table public.couple_answers   enable row level security;
revoke all on table public.couple_questions from anon;
revoke all on table public.couple_answers   from anon;

drop policy if exists couple_questions_select on public.couple_questions;
create policy couple_questions_select on public.couple_questions
  for select to authenticated
  using (true);

-- 내 답은 늘 보이고, 상대 답은 «같은 커플 + 내가 같은 질문에 답함»일 때만 보인다.
drop policy if exists couple_answers_select on public.couple_answers;
create policy couple_answers_select on public.couple_answers
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (
      public.is_couple_member(space_id)
      and public.has_answered_couple_question(space_id, question_id)
    )
  );

-- 새 답은 연결 중인 커플에서 본인 이름으로만.
drop policy if exists couple_answers_insert on public.couple_answers;
create policy couple_answers_insert on public.couple_answers
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and public.is_active_couple_member(space_id)
  );

-- 고치기도 본인 답만, 연결 중일 때만. 지우기 정책은 두지 않는다(공간이 지워질 때 함께 지워짐).
drop policy if exists couple_answers_update on public.couple_answers;
create policy couple_answers_update on public.couple_answers
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and public.is_active_couple_member(space_id)
  );


-- ── 4. 사진·손글씨 ─────────────────────────────────────────────────────────────
-- 파일은 비공개 버킷 couple-media 의 <space_id>/photos/… · <space_id>/drawings/… 에 둔다(서명 URL 로 보기).
create table if not exists public.couple_photos (
  id           uuid primary key default gen_random_uuid(),
  space_id     uuid not null references public.spaces(id) on delete cascade,
  uploaded_by  uuid not null references public.users(id) on delete cascade,
  taken_on     date not null default current_date,            -- 캘린더 칸에 붙는 날짜
  storage_path text not null unique,
  caption      text check (char_length(caption) <= 500),
  created_at   timestamptz not null default now(),
  -- 파일 경로가 자기 공간 폴더 안인지(다른 커플 폴더를 가리키는 행 방지)
  constraint couple_photos_path_in_space check (storage_path like space_id::text || '/photos/%')
);
comment on table public.couple_photos is '둘의 사진. 파일은 비공개 버킷 couple-media.';
create index if not exists couple_photos_space_taken_idx on public.couple_photos (space_id, taken_on desc);
create index if not exists couple_photos_uploaded_by_idx on public.couple_photos (uploaded_by);

create table if not exists public.couple_drawings (
  id         uuid primary key default gen_random_uuid(),
  space_id   uuid not null references public.spaces(id) on delete cascade,
  sender_id  uuid not null references public.users(id) on delete cascade,
  strokes    jsonb not null,                                   -- 획 벡터(다시 그리기·실시간 현황용)
  image_path text,                                             -- 위젯용 이미지(앱이 만들어 올림)
  created_at timestamptz not null default now(),
  constraint couple_drawings_strokes_size check (pg_column_size(strokes) <= 200000),
  constraint couple_drawings_path_in_space check (image_path is null or image_path like space_id::text || '/drawings/%')
);
comment on table public.couple_drawings is '손글씨 그림. 상대 잠금화면·홈 위젯에 뜬다.';
create index if not exists couple_drawings_space_created_idx on public.couple_drawings (space_id, created_at desc);
create index if not exists couple_drawings_sender_idx on public.couple_drawings (sender_id);

alter table public.couple_photos   enable row level security;
alter table public.couple_drawings enable row level security;
revoke all on table public.couple_photos   from anon;
revoke all on table public.couple_drawings from anon;

-- 보기: 같은 커플(끊긴 뒤 90일 보관 중 포함) · 올리기: 연결 중인 커플에서 본인 이름으로 · 지우기: 올린 사람만
drop policy if exists couple_photos_select on public.couple_photos;
create policy couple_photos_select on public.couple_photos
  for select to authenticated
  using (public.is_couple_member(space_id));

drop policy if exists couple_photos_insert on public.couple_photos;
create policy couple_photos_insert on public.couple_photos
  for insert to authenticated
  with check (uploaded_by = (select auth.uid()) and public.is_active_couple_member(space_id));

drop policy if exists couple_photos_update on public.couple_photos;
create policy couple_photos_update on public.couple_photos
  for update to authenticated
  using (uploaded_by = (select auth.uid()))
  with check (uploaded_by = (select auth.uid()) and public.is_active_couple_member(space_id));

drop policy if exists couple_photos_delete on public.couple_photos;
create policy couple_photos_delete on public.couple_photos
  for delete to authenticated
  using (uploaded_by = (select auth.uid()));

drop policy if exists couple_drawings_select on public.couple_drawings;
create policy couple_drawings_select on public.couple_drawings
  for select to authenticated
  using (public.is_couple_member(space_id));

drop policy if exists couple_drawings_insert on public.couple_drawings;
create policy couple_drawings_insert on public.couple_drawings
  for insert to authenticated
  with check (sender_id = (select auth.uid()) and public.is_active_couple_member(space_id));

drop policy if exists couple_drawings_delete on public.couple_drawings;
create policy couple_drawings_delete on public.couple_drawings
  for delete to authenticated
  using (sender_id = (select auth.uid()));

-- 비공개 버킷 — 이미지 형식만 받는다.
insert into storage.buckets (id, name, public, allowed_mime_types)
values ('couple-media', 'couple-media', false,
        array['image/jpeg', 'image/png', 'image/heic', 'image/heif', 'image/webp'])
on conflict (id) do nothing;

-- 경로 첫 폴더 = space_id. 잘못된 경로가 uuid 변환에서 오류를 내지 않도록 CASE 로 먼저 모양을 본다
-- (AND 는 평가 순서를 보장하지 않지만 CASE 는 보장한다).
drop policy if exists couple_media_read   on storage.objects;
drop policy if exists couple_media_insert on storage.objects;
drop policy if exists couple_media_delete on storage.objects;

create policy couple_media_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'couple-media'
    and case
          when (storage.foldername(objects.name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            then public.is_couple_member(((storage.foldername(objects.name))[1])::uuid)
          else false
        end
  );

create policy couple_media_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'couple-media'
    and (storage.foldername(objects.name))[2] in ('photos', 'drawings')
    and case
          when (storage.foldername(objects.name))[1] ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
            then public.is_active_couple_member(((storage.foldername(objects.name))[1])::uuid)
          else false
        end
  );

create policy couple_media_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'couple-media' and owner_id = (select auth.uid())::text);


-- ── 5. 위치 ────────────────────────────────────────────────────────────────────
-- 사람마다 한 줄(최근 위치). 끄면 좌표를 지운다(check). «멈춤»은 기기만 안다 — 상대에게는 멈추기 전 자리가 보인다.
create table if not exists public.couple_locations (
  user_id         uuid primary key references public.users(id) on delete cascade,
  space_id        uuid not null references public.spaces(id) on delete cascade,
  sharing_enabled boolean not null default false,
  lat             double precision check (lat between -90 and 90),
  lng             double precision check (lng between -180 and 180),
  accuracy_m      real check (accuracy_m >= 0),
  located_at      timestamptz,                                 -- 기기가 위치를 잰 시각(상대 화면의 «N분 전»)
  updated_at      timestamptz not null default now(),
  constraint couple_locations_off_means_no_coords check (sharing_enabled or (lat is null and lng is null))
);
comment on table public.couple_locations is '실시간 위치(사람마다 최근 한 줄). 한 명만 켜도 상대에게 보인다. 이력 보관 여부는 위치정보법 확인 뒤 결정.';
create index if not exists couple_locations_space_idx on public.couple_locations (space_id);

drop trigger if exists couple_locations_updated_at on public.couple_locations;
create trigger couple_locations_updated_at
  before update on public.couple_locations
  for each row execute function public.update_updated_at_column();

create table if not exists public.couple_location_consents (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references public.users(id) on delete cascade,
  terms_version text not null check (char_length(terms_version) between 1 and 40),
  agreed_at     timestamptz not null default now(),
  revoked_at    timestamptz
);
comment on table public.couple_location_consents is '위치정보 이용약관 동의 기록(누가·언제·어느 판).';
create index if not exists couple_location_consents_user_idx on public.couple_location_consents (user_id);

alter table public.couple_locations         enable row level security;
alter table public.couple_location_consents enable row level security;
revoke all on table public.couple_locations         from anon;
revoke all on table public.couple_location_consents from anon;

-- 보기: 내 줄은 늘 · 상대 줄은 «상대가 켰고 + 연결 중인 같은 커플»일 때만
drop policy if exists couple_locations_select on public.couple_locations;
create policy couple_locations_select on public.couple_locations
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (sharing_enabled and public.is_active_couple_member(space_id))
  );

drop policy if exists couple_locations_insert on public.couple_locations;
create policy couple_locations_insert on public.couple_locations
  for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_active_couple_member(space_id));

drop policy if exists couple_locations_update on public.couple_locations;
create policy couple_locations_update on public.couple_locations
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()) and public.is_active_couple_member(space_id));

drop policy if exists couple_locations_delete on public.couple_locations;
create policy couple_locations_delete on public.couple_locations
  for delete to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists couple_location_consents_select on public.couple_location_consents;
create policy couple_location_consents_select on public.couple_location_consents
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists couple_location_consents_insert on public.couple_location_consents;
create policy couple_location_consents_insert on public.couple_location_consents
  for insert to authenticated
  with check (user_id = (select auth.uid()));

-- 동의 철회(revoked_at 채우기)만 — 본인 줄
drop policy if exists couple_location_consents_update on public.couple_location_consents;
create policy couple_location_consents_update on public.couple_location_consents
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));


-- ── 6. Pro 공유 ────────────────────────────────────────────────────────────────
/**
 * 커플 기준 실제 요금제 — 본인이 pro 이거나 «연결 중인 커플 상대»가 pro 면 'pro'(LEAD 12-20: 한 명 결제로 둘 다).
 * 호출 가능: 본인(auth.uid() = p_user) 또는 service_role(Edge Function 의 quota 판정).
 * SECURITY DEFINER 안에서는 current_user 가 함수 주인이므로 호출자 판정은 JWT 의 role 로 한다.
 * @param p_user 판정할 사용자 id
 * @returns 'pro' 또는 'free'. 남의 것을 물으면 42501 오류.
 */
create or replace function public.couple_effective_plan(p_user uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  jwt_role text := coalesce(current_setting('request.jwt.claims', true)::json->>'role', '');
begin
  -- 1) 호출자 확인: 본인 또는 service_role 만
  if p_user is distinct from (select auth.uid()) and jwt_role <> 'service_role' then
    raise exception 'couple_effective_plan: forbidden' using errcode = '42501';
  end if;

  -- 2) 본인이 pro
  if exists (select 1 from public.users u where u.id = p_user and u.subscription_plan = 'pro') then
    return 'pro';
  end if;

  -- 3) 연결 중인 커플 상대가 pro
  if exists (
    select 1
    from public.space_members me
    join public.spaces s           on s.id = me.space_id and s.type = 'couple' and s.couple_ended_at is null
    join public.space_members them on them.space_id = me.space_id and them.user_id <> me.user_id
    join public.users u            on u.id = them.user_id and u.subscription_plan = 'pro'
    where me.user_id = p_user
  ) then
    return 'pro';
  end if;

  return 'free';
end;
$$;
revoke execute on function public.couple_effective_plan(uuid) from public, anon;
grant  execute on function public.couple_effective_plan(uuid) to authenticated, service_role;


-- ── 7. 실시간 발행 ─────────────────────────────────────────────────────────────
-- postgres_changes 도 RLS 를 따른다 — 볼 수 있는 줄만 상대에게 전달된다.
alter publication supabase_realtime add table public.couple_answers, public.couple_drawings, public.couple_locations;


-- ============================================================================
-- 되돌리기 (옛 앱은 이 객체들을 쓰지 않으므로 순서대로 지우면 된다)
-- alter publication supabase_realtime drop table public.couple_answers, public.couple_drawings, public.couple_locations;
-- drop function if exists public.couple_effective_plan(uuid);
-- drop policy if exists couple_media_read on storage.objects;
-- drop policy if exists couple_media_insert on storage.objects;
-- drop policy if exists couple_media_delete on storage.objects;
-- delete from storage.buckets where id = 'couple-media';   -- 버킷이 비어 있을 때만
-- drop table if exists public.couple_location_consents, public.couple_locations, public.couple_drawings,
--   public.couple_photos, public.couple_answers, public.couple_questions;
-- drop function if exists public.has_answered_couple_question(uuid, smallint);
-- drop function if exists public.is_active_couple_member(uuid);
-- drop function if exists public.is_couple_member(uuid);
-- alter table public.spaces drop column if exists couple_ended_by, drop column if exists couple_ended_at,
--   drop column if exists couple_started_on;
-- ============================================================================
