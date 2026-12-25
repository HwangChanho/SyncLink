-- ============================================================================
-- 096 초대 확인·만료·사귄 날·가입 이름 시험 (2026-12-23)
-- 쓰는 법: 096_couple_join_confirm.sql 본문 뒤에 붙여 한 요청으로 보낸다(이미 적용했으면 이 파일만).
--   맨 끝에서 일부러 예외를 내 전부 되돌린다 — 결과는 메시지의 «PASS n / FAIL n».
-- 등장인물(커플 공간에 들어간 적 없는 사용자 4명): a(부른 사람) · b(진짜 상대, 혼자 시작한 공간 있음) · c(남) · d
-- ============================================================================
do $$
declare
  ids uuid[]; a uuid; b uuid; c uuid; d uuid;
  s1 uuid; bsolo uuid; k1 text; k2 text; k3 text; bk text;
  st text; n int; okv boolean; v uuid; nu uuid := gen_random_uuid(); nu2 uuid := gen_random_uuid();
  res text := ''; fails int := 0; passes int := 0;
begin
  select array_agg(id) into ids from (
    select u.id from public.users u
    where not u.is_admin
      and not exists (select 1 from public.space_members m join public.spaces s on s.id = m.space_id
                      where m.user_id = u.id and s.type = 'couple')
    order by u.created_at limit 4) x;
  if coalesce(array_length(ids, 1), 0) < 4 then raise exception 'RLS_TEST_RESULT: 준비 실패 — 사용자 4명 부족'; end if;
  a := ids[1]; b := ids[2]; c := ids[3]; d := ids[4];
  k1 := public._new_invite_code(); bk := public._new_invite_code();
  insert into public.spaces (name, type, invite_code, created_by) values ('시험1', 'couple', k1, a) returning id into s1;
  insert into public.spaces (name, type, invite_code, created_by, couple_started_on) values ('b혼자', 'couple', bk, b, '2026-02-11') returning id into bsolo;
  insert into public.space_members (space_id, user_id, role, color) values (s1, a, 'owner', '#EE8577'), (bsolo, b, 'owner', '#EE8577');
  perform set_config('role', 'authenticated', true);

  -- ── 부르기: 7일(101), 다시 불러도 같은 코드 ─────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  if public.issue_couple_invite() = k1 and public.issue_couple_invite() = k1 then passes := passes + 1; res := res || 'T1 같은 코드 유지 ok | ';
  else fails := fails + 1; res := res || 'T1 FAIL | '; end if;
  select count(*) into n from public.spaces where id = s1 and invite_code_expires_at between now() + interval '167 hours' and now() + interval '169 hours';
  if n = 1 then passes := passes + 1; res := res || 'T2 7일 만료 ok | '; else fails := fails + 1; res := res || 'T2 FAIL | '; end if;

  -- ── 남(c)이 먼저 수락 → 연결되지 않고 요청만 ──────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  v := public.accept_couple_invite(k1, '#93C1E0');
  v := public.accept_couple_invite(k1, '#93C1E0'); -- 두 번 눌러도 하나
  select status into st from public.preview_couple_invite(k1);
  if st = 'requested' then passes := passes + 1; res := res || 'T3 기다리는 중 상태 ok | '; else fails := fails + 1; res := res || 'T3 FAIL(' || coalesce(st, 'null') || ') | '; end if;
  -- c 가 스스로 «맞아요»를 눌러도 아무 일 없다
  if not public.answer_couple_join(c, true) then passes := passes + 1; res := res || 'T4 본인 승인 안 됨 ok | '; else fails := fails + 1; res := res || 'T4 FAIL | '; end if;
  -- 표를 직접 읽을 수 없다
  begin
    select count(*) into n from public.couple_join_requests;
    fails := fails + 1; res := res || 'T5 FAIL(표가 읽힘) | ';
  exception when others then
    if sqlstate = '42501' then passes := passes + 1; res := res || 'T5 표 직접 읽기 막힘 ok | '; else fails := fails + 1; res := res || 'T5 FAIL(' || sqlerrm || ') | '; end if;
  end;
  -- 1.x 합류 함수로 건너뛰기
  begin
    v := public.join_space_by_invite_code(k1, '#93C1E0');
    fails := fails + 1; res := res || 'T6 FAIL(옛 함수로 들어감) | ';
  exception when others then
    if sqlerrm = 'invite_invalid' then passes := passes + 1; res := res || 'T6 옛 합류 함수 막힘 ok | '; else fails := fails + 1; res := res || 'T6 FAIL(' || sqlerrm || ') | '; end if;
  end;
  perform set_config('role', 'none', true);
  select count(*) into n from public.space_members where space_id = s1;
  if n = 1 then passes := passes + 1; res := res || 'T7 아직 연결 안 됨 ok | '; else fails := fails + 1; res := res || 'T7 FAIL(' || n || ') | '; end if;
  select count(*) into n from public.notifications_queue where recipient_user_id = a and actor_user_id = c and type = 'couple_join_request';
  if n = 1 then passes := passes + 1; res := res || 'T8 확인 알림 한 번 ok | '; else fails := fails + 1; res := res || 'T8 FAIL(' || n || ') | '; end if;
  perform set_config('role', 'authenticated', true);

  -- ── a 가 «아니에요» → 옛 링크 못 씀 ───────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.my_couple_join_requests() q where q.user_id = c;
  if n = 1 then passes := passes + 1; res := res || 'T9 요청 목록 ok | '; else fails := fails + 1; res := res || 'T9 FAIL(' || n || ') | '; end if;
  okv := public.answer_couple_join(c, false);
  select invite_code into k2 from public.spaces where id = s1;
  if not okv and k2 <> k1 then passes := passes + 1; res := res || 'T10 거절하면 코드 바뀜 ok | '; else fails := fails + 1; res := res || 'T10 FAIL | '; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  select count(*) into n from public.preview_couple_invite(k1);
  if n = 0 then passes := passes + 1; res := res || 'T11 옛 링크 없는 초대 ok | '; else fails := fails + 1; res := res || 'T11 FAIL | '; end if;

  -- ── 만료 → 수락 막힘, 다시 부르면 새 코드 ─────────────────────────────────
  perform set_config('role', 'none', true);
  update public.spaces set invite_code_expires_at = now() - interval '1 minute' where id = s1;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin
    v := public.accept_couple_invite(k2, '#93C1E0');
    fails := fails + 1; res := res || 'T12 FAIL(만료인데 됨) | ';
  exception when others then
    if sqlerrm = 'invite_expired' then passes := passes + 1; res := res || 'T12 만료 막힘 ok | '; else fails := fails + 1; res := res || 'T12 FAIL(' || sqlerrm || ') | '; end if;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  k3 := public.issue_couple_invite();
  if k3 <> k2 then passes := passes + 1; res := res || 'T13 만료 뒤 새 코드 ok | '; else fails := fails + 1; res := res || 'T13 FAIL | '; end if;

  -- ── 기다리는 중 만료돼도 요청은 살아 있고, 그만두면 사라진다 ─────────────
  perform set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated')::text, true);
  v := public.accept_couple_invite(k3, '#93C1E0');
  perform public.cancel_couple_join();
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  v := public.accept_couple_invite(k3, '#93C1E0');
  perform set_config('role', 'none', true);
  update public.spaces set invite_code_expires_at = now() - interval '1 minute' where id = s1;
  perform set_config('role', 'authenticated', true);
  select status into st from public.preview_couple_invite(k3);
  if st = 'requested' then passes := passes + 1; res := res || 'T14 기다리는 중엔 만료 안 봄 ok | '; else fails := fails + 1; res := res || 'T14 FAIL(' || coalesce(st, 'null') || ') | '; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.my_couple_join_requests();
  if n = 1 then passes := passes + 1; res := res || 'T15 그만둔 요청 사라짐 ok | '; else fails := fails + 1; res := res || 'T15 FAIL(' || n || ') | '; end if;

  -- ── a 가 «맞아요» → 연결, b 의 혼자 공간 합쳐짐 ───────────────────────────
  if public.answer_couple_join(b, true) then passes := passes + 1; res := res || 'T16 승인 ok | '; else fails := fails + 1; res := res || 'T16 FAIL | '; end if;
  if not public.answer_couple_join(b, true) then passes := passes + 1; res := res || 'T17 두 번 눌러도 한 번 ok | '; else fails := fails + 1; res := res || 'T17 FAIL | '; end if;
  perform set_config('role', 'none', true);
  select count(*) into n from public.space_members where space_id = s1 and user_id in (a, b);
  if n = 2 then passes := passes + 1; res := res || 'T18 둘이 됨 ok | '; else fails := fails + 1; res := res || 'T18 FAIL(' || n || ') | '; end if;
  select count(*) into n from public.spaces where id = bsolo;
  if n = 0 and exists (select 1 from public.spaces where id = s1 and couple_started_on = '2026-02-11')
  then passes := passes + 1; res := res || 'T19 혼자 공간 합침·날짜 이어받음 ok | '; else fails := fails + 1; res := res || 'T19 FAIL | '; end if;
  select count(*) into n from public.notifications_queue where recipient_user_id = b and type = 'couple_join_approved';
  if n = 1 then passes := passes + 1; res := res || 'T20 연결 알림 ok | '; else fails := fails + 1; res := res || 'T20 FAIL(' || n || ') | '; end if;
  perform set_config('role', 'authenticated', true);

  -- ── 사귄 날: 초대받은 b 도 고친다 · 남은 못 고친다 ────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.set_couple_started_on(s1, '2026-03-03');
  select count(*) into n from public.spaces where id = s1 and couple_started_on = '2026-03-03';
  if n = 1 then passes := passes + 1; res := res || 'T21 초대받은 쪽 사귄 날 ok | '; else fails := fails + 1; res := res || 'T21 FAIL | '; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin
    perform public.set_couple_started_on(s1, '2020-01-01');
    fails := fails + 1; res := res || 'T22 FAIL(남이 고침) | ';
  exception when others then
    if sqlstate = '42501' then passes := passes + 1; res := res || 'T22 남은 막힘 ok | '; else fails := fails + 1; res := res || 'T22 FAIL(' || sqlerrm || ') | '; end if;
  end;

  -- ── 끊고 다시 연결 → 옛 공간이 돌아온다 ───────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.end_couple(s1);
  perform set_config('role', 'none', true);
  k1 := public._new_invite_code();
  insert into public.spaces (name, type, invite_code, created_by) values ('시험2', 'couple', k1, a) returning id into v;
  insert into public.space_members (space_id, user_id, role, color) values (v, a, 'owner', '#EE8577');
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.accept_couple_invite(k1, '#93C1E0');
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  okv := public.answer_couple_join(b, true);
  perform set_config('role', 'none', true);
  if okv and exists (select 1 from public.spaces where id = s1 and couple_ended_at is null) and not exists (select 1 from public.spaces where id = v)
  then passes := passes + 1; res := res || 'T23 옛 공간 되살림 ok | '; else fails := fails + 1; res := res || 'T23 FAIL | '; end if;

  -- ── 가입 이름 ─────────────────────────────────────────────────────────────
  insert into auth.users (id, email, raw_user_meta_data) values
    (nu, 'join-test-1@example.invalid', '{"full_name":"홍길동","name":"길동"}'), (nu2, 'join-test-2@example.invalid', '{"full_name":" "}');
  select count(*) into n from public.users where (id = nu and nickname = '홍길동') or (id = nu2 and nickname = 'join-test-2');
  if n = 2 then passes := passes + 1; res := res || 'T24 가입 이름 ok | '; else fails := fails + 1; res := res || 'T24 FAIL(' || n || ') | '; end if;

  -- ── 로그인 안 한 사람 ─────────────────────────────────────────────────────
  perform set_config('role', 'anon', true);
  begin
    perform public.answer_couple_join(b, true);
    fails := fails + 1; res := res || 'T25 FAIL(anon 실행됨) | ';
  exception when others then
    if sqlstate = '42501' then passes := passes + 1; res := res || 'T25 anon 막힘 ok | '; else fails := fails + 1; res := res || 'T25 FAIL(' || sqlerrm || ') | '; end if;
  end;

  perform set_config('role', 'none', true);
  raise exception 'RLS_TEST_RESULT: PASS % / FAIL % :: %', passes, fails, res;
end;
$$;
