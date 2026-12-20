-- ============================================================================
-- 085 — 오늘의 질문 상태 · 콕 찌르기 · 받는 사람 언어 (2026-12-21, 계획서 단계 D)
--
-- 12-21 LEAD 결정:
--   - 새 질문 = 둘 다 답한 «다음 날 0시»(기기 시간). 서버는 «둘 다 답한 마지막 질문과 그 시각»만 주고,
--     «오늘 끝냈으니 내일 새 질문» 판정은 앱이 기기 날짜로 한다(서버는 사용자 시간대를 모른다).
--   - 콕 찌르기 = 무료 하루 1번 · Pro 무제한(Pro = 둘 중 한 명, couple_effective_plan).
--     «하루» = 최근 24시간(서버 시각) — 기기 날짜를 받으면 날짜를 바꿔 보내 제한을 넘을 수 있다.
--     Pro 도 1분에 1번까지만(누르기 연타·스크립트로 상대에게 알림이 쏟아지는 것을 막는 안전장치).
--
-- 내용:
--   1. users.locale — 서버 푸시 문구 언어(ko·en·ja·zh). 앱이 언어를 고를 때·로그인할 때 본인이 쓴다. null = 한국어.
--   2. couple_question_state(space) — 지금 질문 · 나/상대 답 여부(상대 답 «내용»은 RLS 로 계속 가림) · 마지막 완료 · 콕 가능 여부
--   3. couple_nudges + nudge_couple_partner(space) — 검사 · 기록 · 알림 큐(notifications_queue) 넣기
--      발송은 기존 dispatch-notifications(1분 cron)가 한다 → 그 함수에 'couple_nudge' 문구를 더해 재배포한다.
--   4. notifications_queue.type 에 'couple_nudge' 허용
--
-- 옛 앱(1.5.2)은 이 객체들을 쓰지 않는다. 추가만 한다.
-- 시험: supabase/tests/085_couple_question_state_nudge_test.sql (되돌림 트랜잭션).
-- 되돌리기: 파일 맨 아래 주석.
-- ============================================================================


-- ── 1. 받는 사람 언어 ──────────────────────────────────────────────────────────
alter table public.users
  add column if not exists locale text check (locale in ('ko', 'en', 'ja', 'zh'));
comment on column public.users.locale is '앱 언어(서버 푸시 문구용). null = 한국어. 본인이 쓴다(users_update_own).';


-- ── 2. 콕 찌르기 기록 ─────────────────────────────────────────────────────────
-- 횟수 제한 판정용. 앱은 직접 읽고 쓰지 않는다(정책 없음 = 서버 함수만) — 가능 여부는 상태 함수가 알려 준다.
create table if not exists public.couple_nudges (
  id          uuid primary key default gen_random_uuid(),
  space_id    uuid not null references public.spaces(id) on delete cascade,
  sender_id   uuid not null references public.users(id) on delete cascade,
  question_id smallint not null references public.couple_questions(id) on delete cascade,
  created_at  timestamptz not null default now()
);
comment on table public.couple_nudges is '콕 찌르기 기록(횟수 제한용). 서버 함수만 읽고 쓴다.';
create index if not exists couple_nudges_sender_created_idx on public.couple_nudges (sender_id, created_at desc);
create index if not exists couple_nudges_space_id_idx on public.couple_nudges (space_id);
create index if not exists couple_nudges_question_id_idx on public.couple_nudges (question_id);
alter table public.couple_nudges enable row level security;
revoke all on table public.couple_nudges from anon, authenticated;


-- ── 3. 알림 큐 종류 ───────────────────────────────────────────────────────────
alter table public.notifications_queue drop constraint if exists notifications_queue_type_check;
alter table public.notifications_queue add constraint notifications_queue_type_check
  check (type = any (array['event_added', 'event_updated', 'event_deleted', 'message_received', 'couple_nudge']));


-- ── 4. 내부 판정: 지금 질문 · 상대 · 콕 가능 여부 ───────────────────────────────
/**
 * (내부 전용) 커플 공간의 질문 진행 — 상태 함수와 콕 찌르기 함수가 같은 판정을 쓰도록 한 곳에 둔다.
 *
 * @param p_space 공간 id
 * @param p_user  판정 기준 사용자(호출하는 쪽이 auth.uid() 를 넘긴다 — 밖에서 부를 수 없게 권한을 모두 막는다)
 * @returns 1행:
 *          current_question_id — 둘 다 답하지 않은 가장 앞 질문(질문이 없거나 전부 끝났으면 null)
 *          me_answered·partner_answered — 지금 질문에 각자 답했나(상대 답 «내용»은 여기서 주지 않는다)
 *          last_done_question_id·last_done_at — 둘 다 답한 가장 최근 질문과 «두 번째 답» 시각
 *          done_count — 둘 다 답한 질문 수(«함께 연 질문 N개»)
 *          partner_id — 상대(없으면 null) · nudge_block — 콕 찌르기를 못 하는 이유(가능하면 null)
 *            no_partner · ended · no_question · not_answered · limit(무료 24시간 1번) · too_soon(1분 간격)
 *            («내가 답했고 상대도 답함»은 없다 — 지금 질문은 정의상 둘 다 답하지 않은 질문이다)
 */
create or replace function public._couple_question_progress(p_space uuid, p_user uuid)
returns table (
  current_question_id   smallint,
  me_answered           boolean,
  partner_answered      boolean,
  last_done_question_id smallint,
  last_done_at          timestamptz,
  done_count            integer,
  partner_id            uuid,
  nudge_block           text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_current smallint;
  v_me boolean := false;
  v_partner_done boolean := false;
  v_last_id smallint;
  v_last_at timestamptz;
  v_done int := 0;
  v_partner uuid;
  v_ended boolean;
  v_block text;
  v_last_nudge timestamptz;
begin
  -- 1) 둘 다 답한 질문들(한 공간에는 최대 두 사람이라 «서로 다른 답한 사람 2명» = 둘 다)
  select count(*)::int into v_done
  from (
    select a.question_id from public.couple_answers a
    where a.space_id = p_space
    group by a.question_id
    having count(distinct a.user_id) >= 2
  ) d;

  select d.question_id, d.done_at into v_last_id, v_last_at
  from (
    select a.question_id, max(a.created_at) as done_at
    from public.couple_answers a
    where a.space_id = p_space
    group by a.question_id
    having count(distinct a.user_id) >= 2
  ) d
  order by d.done_at desc, d.question_id desc
  limit 1;

  -- 2) 지금 질문 = 둘 다 답하지 않은 가장 앞 질문
  select min(q.id) into v_current
  from public.couple_questions q
  where not exists (
    select 1 from public.couple_answers a
    where a.space_id = p_space and a.question_id = q.id
    group by a.question_id
    having count(distinct a.user_id) >= 2
  );

  -- 3) 상대 · 연결 끊김 여부
  select m.user_id into v_partner
  from public.space_members m
  where m.space_id = p_space and m.user_id <> p_user
  limit 1;
  select s.couple_ended_at is not null into v_ended from public.spaces s where s.id = p_space;

  -- 4) 지금 질문에 각자 답했나
  if v_current is not null then
    v_me := exists (select 1 from public.couple_answers a
                    where a.space_id = p_space and a.question_id = v_current and a.user_id = p_user);
    v_partner_done := exists (select 1 from public.couple_answers a
                              where a.space_id = p_space and a.question_id = v_current and a.user_id <> p_user);
  end if;

  -- 5) 콕 찌르기 가능 여부 — 앞의 조건부터 차례로(화면은 이유 하나만 쓴다)
  if v_partner is null then v_block := 'no_partner';
  elsif coalesce(v_ended, false) then v_block := 'ended';
  elsif v_current is null then v_block := 'no_question';
  elsif not v_me then v_block := 'not_answered';
  else
    select max(n.created_at) into v_last_nudge from public.couple_nudges n where n.sender_id = p_user;
    if v_last_nudge is not null and v_last_nudge > now() - interval '1 minute' then
      v_block := 'too_soon';
    elsif v_last_nudge is not null and v_last_nudge > now() - interval '24 hours'
          and public.couple_effective_plan(p_user) <> 'pro' then
      v_block := 'limit';
    end if;
  end if;

  return query select v_current, v_me, v_partner_done, v_last_id, v_last_at, v_done, v_partner, v_block;
end;
$$;
-- 내부 전용: p_user 를 아무 값으로 넘기면 남의 진행을 볼 수 있으므로 누구도 직접 부르지 못하게 한다
-- (아래 두 SECURITY DEFINER 함수는 함수 주인 권한으로 부르므로 영향 없다).
revoke execute on function public._couple_question_progress(uuid, uuid) from public, anon, authenticated;


-- ── 5. 상태 조회(앱) ───────────────────────────────────────────────────────────
/**
 * 오늘의 질문 화면·홈 카드가 쓰는 상태. 호출자 기준.
 *
 * @param p_space 커플 공간 id(연결이 끊긴 커플도 읽기는 된다)
 * @returns 1행 — 필드 뜻은 _couple_question_progress 와 같다. nudge_block 이 null 이면 콕 찌르기 버튼을 켠다.
 * @throws 42501 not_member — 호출자가 이 커플의 구성원이 아님
 */
create or replace function public.couple_question_state(p_space uuid)
returns table (
  current_question_id   smallint,
  me_answered           boolean,
  partner_answered      boolean,
  last_done_question_id smallint,
  last_done_at          timestamptz,
  done_count            integer,
  nudge_block           text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not public.is_couple_member(p_space) then
    raise exception 'not_member' using errcode = '42501';
  end if;
  return query
    select p.current_question_id, p.me_answered, p.partner_answered,
           p.last_done_question_id, p.last_done_at, p.done_count, p.nudge_block
    from public._couple_question_progress(p_space, v_uid) p;
end;
$$;
revoke execute on function public.couple_question_state(uuid) from public, anon;
grant  execute on function public.couple_question_state(uuid) to authenticated;


-- ── 6. 콕 찌르기(앱) ──────────────────────────────────────────────────────────
/**
 * 상대에게 «답해 주세요» 알림을 보낸다 — 검사·기록·알림 큐 넣기를 한 트랜잭션에서.
 *
 * @param p_space 커플 공간 id
 * @throws 42501 not_member · P0001 no_partner/ended/no_question/not_answered/limit/too_soon
 *         (오류 메시지 = 이유 코드 그대로 — 앱이 문구로 바꾼다)
 * 주의: 같은 사람이 동시에 두 번 눌러도 제한을 넘지 않게 사용자 단위 잠금을 건다.
 */
create or replace function public.nudge_couple_partner(p_space uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  p record;
  v_nick text;
begin
  if v_uid is null or not public.is_couple_member(p_space) then
    raise exception 'not_member' using errcode = '42501';
  end if;

  -- 같은 사용자의 동시 호출을 한 줄로 세운다(트랜잭션이 끝나면 풀림)
  perform pg_advisory_xact_lock(hashtextextended('couple_nudge:' || v_uid::text, 0));

  select * into p from public._couple_question_progress(p_space, v_uid);
  if p.nudge_block is not null then
    raise exception '%', p.nudge_block using errcode = 'P0001';
  end if;

  insert into public.couple_nudges (space_id, sender_id, question_id)
    values (p_space, v_uid, p.current_question_id);

  select u.nickname into v_nick from public.users u where u.id = v_uid;
  insert into public.notifications_queue (space_id, recipient_user_id, actor_user_id, type, payload)
    values (p_space, p.partner_id, v_uid, 'couple_nudge',
            jsonb_build_object('actor_nickname', coalesce(v_nick, ''), 'question_id', p.current_question_id));
end;
$$;
revoke execute on function public.nudge_couple_partner(uuid) from public, anon;
grant  execute on function public.nudge_couple_partner(uuid) to authenticated;


-- ============================================================================
-- 되돌리기 (옛 앱은 이 객체들을 쓰지 않는다)
-- drop function if exists public.nudge_couple_partner(uuid);
-- drop function if exists public.couple_question_state(uuid);
-- drop function if exists public._couple_question_progress(uuid, uuid);
-- delete from public.notifications_queue where type = 'couple_nudge';
-- alter table public.notifications_queue drop constraint if exists notifications_queue_type_check;
-- alter table public.notifications_queue add constraint notifications_queue_type_check
--   check (type = any (array['event_added', 'event_updated', 'event_deleted', 'message_received']));
-- drop table if exists public.couple_nudges;
-- alter table public.users drop column if exists locale;
-- ============================================================================
