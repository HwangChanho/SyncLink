-- ============================================================================
-- 085 오늘의 질문 상태 · 콕 찌르기 시험 (2026-12-21)
--
-- 쓰는 법: 085_couple_question_state_nudge.sql 본문 뒤에 이 파일을 붙여 한 요청으로 보낸다(083·084 가 적용된 DB).
--   맨 끝에서 일부러 예외를 내 전부 되돌린다 — 결과는 메시지의 «PASS n / FAIL n».
--
-- 등장인물(커플 공간에 들어간 적 없는 무료 일반 사용자 3명): a · b · c
--   공간1 = a·b 커플 · 공간2 = c 혼자
--   시험 질문 = -3 · -2 · -1 (음수 id — 운영 질문(1부터)이 들어 있어도 늘 «가장 앞»이 되게)
-- ============================================================================
do $$
declare
  a uuid; b uuid; c uuid;
  s1 uuid; s2 uuid;
  r record; n int;
  res text := ''; fails int := 0; passes int := 0;
begin
  -- ── 준비 ───────────────────────────────────────────────────────────────────
  select array_agg(id) into strict r from (
    select u.id from public.users u
    where not u.is_admin and u.subscription_plan is distinct from 'pro'
      and not exists (select 1 from public.space_members m join public.spaces s on s.id = m.space_id
                      where m.user_id = u.id and s.type = 'couple')
    order by u.created_at limit 3) x;
  if array_length(r.array_agg, 1) < 3 then raise exception 'RLS_TEST_RESULT: 준비 실패 — 사용자 3명 부족'; end if;
  a := r.array_agg[1]; b := r.array_agg[2]; c := r.array_agg[3];

  insert into public.spaces (name, type, invite_code, created_by)
    values ('시험1', 'couple', upper(substr(md5(random()::text), 1, 6)), a) returning id into s1;
  insert into public.spaces (name, type, invite_code, created_by)
    values ('시험2', 'couple', upper(substr(md5(random()::text), 1, 6)), c) returning id into s2;
  insert into public.space_members (space_id, user_id, role, color) values
    (s1, a, 'owner', '#EE8577'), (s1, b, 'member', '#93C1E0'), (s2, c, 'owner', '#EE8577');
  insert into public.couple_questions (id, body_ko) values (-3, '시험 질문 1'), (-2, '시험 질문 2'), (-1, '시험 질문 3');

  perform set_config('role', 'authenticated', true);

  -- ── 처음 상태 ───────────────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select * into r from public.couple_question_state(s1);
  if r.current_question_id = -3 and not r.me_answered and not r.partner_answered and r.done_count = 0
     and r.last_done_question_id is null and r.nudge_block = 'not_answered'
  then passes := passes + 1; res := res || 'T1 처음 -3·안 답함·not_answered ok | ';
  else fails := fails + 1; res := res || 'T1 FAIL(' || coalesce(r.current_question_id::text, 'null') || '/' || coalesce(r.nudge_block, 'null') || ') | '; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  insert into public.couple_answers (space_id, question_id, user_id, body) values (s2, -3, c, 'c 혼자 답');
  select * into r from public.couple_question_state(s2);
  if r.me_answered and r.nudge_block = 'no_partner'
  then passes := passes + 1; res := res || 'T2 혼자 no_partner ok | ';
  else fails := fails + 1; res := res || 'T2 FAIL(' || coalesce(r.nudge_block, 'null') || ') | '; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin
    select count(*) into n from public.couple_question_state(s2);
    fails := fails + 1; res := res || 'T3 FAIL(남의 공간 읽힘) | ';
  exception when others then
    if sqlstate = '42501' then passes := passes + 1; res := res || 'T3 남의 공간 막힘 ok | ';
    else fails := fails + 1; res := res || 'T3 FAIL(' || sqlerrm || ') | '; end if;
  end;

  -- ── a 답 → 콕 찌르기 ────────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.couple_answers (space_id, question_id, user_id, body) values (s1, -3, a, 'a 답');
  select * into r from public.couple_question_state(s1);
  if r.me_answered and not r.partner_answered and r.nudge_block is null
  then passes := passes + 1; res := res || 'T4 답한 뒤 콕 가능 ok | ';
  else fails := fails + 1; res := res || 'T4 FAIL(' || coalesce(r.nudge_block, 'null') || ') | '; end if;

  begin
    perform public.nudge_couple_partner(s1);
    passes := passes + 1; res := res || 'T5 콕 성공 ok | ';
  exception when others then
    fails := fails + 1; res := res || 'T5 FAIL(' || sqlerrm || ') | ';
  end;

  begin
    perform public.nudge_couple_partner(s1);
    fails := fails + 1; res := res || 'T6 FAIL(연속 허용) | ';
  exception when others then
    if sqlerrm = 'too_soon' then passes := passes + 1; res := res || 'T6 1분 안 too_soon ok | ';
    else fails := fails + 1; res := res || 'T6 FAIL(' || sqlerrm || ') | '; end if;
  end;

  -- 알림 큐·기록 확인(관리자 권한으로 읽기)
  perform set_config('role', 'none', true);
  select count(*) into n from public.notifications_queue
   where space_id = s1 and recipient_user_id = b and actor_user_id = a and type = 'couple_nudge'
     and (payload->>'question_id')::int = -3;
  if n = 1 then passes := passes + 1; res := res || 'T7 큐 1행(b 에게) ok | ';
  else fails := fails + 1; res := res || 'T7 FAIL(큐 ' || n || ') | '; end if;

  -- 1분이 지난 것처럼 → 무료는 24시간 1번
  update public.couple_nudges set created_at = now() - interval '2 minutes' where sender_id = a;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin
    perform public.nudge_couple_partner(s1);
    fails := fails + 1; res := res || 'T8 FAIL(무료 두 번째 허용) | ';
  exception when others then
    if sqlerrm = 'limit' then passes := passes + 1; res := res || 'T8 무료 24시간 limit ok | ';
    else fails := fails + 1; res := res || 'T8 FAIL(' || sqlerrm || ') | '; end if;
  end;

  -- ── b 쪽 · 둘 다 답함 ───────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select * into r from public.couple_question_state(s1);
  if r.current_question_id = -3 and not r.me_answered and r.partner_answered and r.nudge_block = 'not_answered'
  then passes := passes + 1; res := res || 'T9 b: 상대 답함·내 차례 ok | ';
  else fails := fails + 1; res := res || 'T9 FAIL(' || coalesce(r.nudge_block, 'null') || ') | '; end if;

  -- 상대 답 «내용»은 여전히 가려진다(083 RLS) — 상태 함수가 내용을 새지 않는지 함께 본다
  select count(*) into n from public.couple_answers where space_id = s1 and user_id = a;
  if n = 0 then passes := passes + 1; res := res || 'T10 답 전 상대 답 내용 가림 ok | ';
  else fails := fails + 1; res := res || 'T10 FAIL(' || n || ') | '; end if;

  insert into public.couple_answers (space_id, question_id, user_id, body) values (s1, -3, b, 'b 답');
  select * into r from public.couple_question_state(s1);
  if r.current_question_id = -2 and r.done_count = 1 and r.last_done_question_id = -3
     and r.last_done_at is not null and not r.me_answered and not r.partner_answered
  then passes := passes + 1; res := res || 'T11 둘 다 답 → 다음 -2·완료 1 ok | ';
  else fails := fails + 1; res := res || 'T11 FAIL(' || coalesce(r.current_question_id::text, 'null') || '/' || r.done_count || ') | '; end if;

  -- ── 상대(b)가 Pro → a 도 무제한(1분 간격만) ──────────────────────────────────
  perform set_config('role', 'none', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  update public.users set subscription_plan = 'pro' where id = b;
  update public.couple_nudges set created_at = now() - interval '2 minutes' where sender_id = a;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.couple_answers (space_id, question_id, user_id, body) values (s1, -2, a, 'a 답 2');
  begin
    perform public.nudge_couple_partner(s1);
    passes := passes + 1; res := res || 'T12 상대 Pro → 24시간 안 두 번째 콕 ok | ';
  exception when others then
    fails := fails + 1; res := res || 'T12 FAIL(' || sqlerrm || ') | ';
  end;
  begin
    perform public.nudge_couple_partner(s1);
    fails := fails + 1; res := res || 'T13 FAIL(Pro 연타 허용) | ';
  exception when others then
    if sqlerrm = 'too_soon' then passes := passes + 1; res := res || 'T13 Pro 도 1분 간격 ok | ';
    else fails := fails + 1; res := res || 'T13 FAIL(' || sqlerrm || ') | '; end if;
  end;

  -- ── 직접 접근 막힘 ──────────────────────────────────────────────────────────
  begin
    select count(*) into n from public._couple_question_progress(s1, b);
    fails := fails + 1; res := res || 'T14 FAIL(내부 함수 실행됨) | ';
  exception when others then
    if sqlstate = '42501' then passes := passes + 1; res := res || 'T14 내부 함수 막힘 ok | ';
    else fails := fails + 1; res := res || 'T14 FAIL(' || sqlerrm || ') | '; end if;
  end;
  begin
    select count(*) into n from public.couple_nudges;
    fails := fails + 1; res := res || 'T15 FAIL(기록 표 읽힘) | ';
  exception when others then
    if sqlstate = '42501' then passes := passes + 1; res := res || 'T15 기록 표 막힘 ok | ';
    else fails := fails + 1; res := res || 'T15 FAIL(' || sqlerrm || ') | '; end if;
  end;

  -- ── 언어 칸 ─────────────────────────────────────────────────────────────────
  update public.users set locale = 'en' where id = a;
  get diagnostics n = row_count;
  if n = 1 then passes := passes + 1; res := res || 'T16 본인 언어 저장 ok | ';
  else fails := fails + 1; res := res || 'T16 FAIL(' || n || ') | '; end if;
  begin
    update public.users set locale = 'fr' where id = a;
    fails := fails + 1; res := res || 'T17 FAIL(fr 허용) | ';
  exception when others then
    if sqlstate = '23514' then passes := passes + 1; res := res || 'T17 없는 언어 막힘 ok | ';
    else fails := fails + 1; res := res || 'T17 FAIL(' || sqlerrm || ') | '; end if;
  end;

  -- ── 끊긴 커플 ───────────────────────────────────────────────────────────────
  perform set_config('role', 'none', true);
  update public.spaces set couple_ended_at = now() where id = s1;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select * into r from public.couple_question_state(s1);
  if r.nudge_block = 'ended' then passes := passes + 1; res := res || 'T18 끊긴 커플 ended(읽기는 됨) ok | ';
  else fails := fails + 1; res := res || 'T18 FAIL(' || coalesce(r.nudge_block, 'null') || ') | '; end if;

  -- ── 로그인 안 한 사람 ───────────────────────────────────────────────────────
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  begin
    select count(*) into n from public.couple_question_state(s1);
    fails := fails + 1; res := res || 'T19 FAIL(anon 실행됨) | ';
  exception when others then
    if sqlstate = '42501' then passes := passes + 1; res := res || 'T19 anon 막힘 ok | ';
    else fails := fails + 1; res := res || 'T19 FAIL(' || sqlerrm || ') | '; end if;
  end;

  perform set_config('role', 'none', true);
  raise exception 'RLS_TEST_RESULT: PASS % / FAIL % :: %', passes, fails, res;
end;
$$;
