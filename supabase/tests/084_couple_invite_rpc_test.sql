-- ============================================================================
-- 084 커플 연결 RPC 시험 (2026-12-20)
--
-- 쓰는 법: 084_couple_invite_rpc.sql 본문 뒤에 이 파일을 붙여 한 요청으로 보낸다(083 이 적용된 DB).
--   맨 끝에서 일부러 예외를 내 전부 되돌린다 — 결과는 메시지의 «PASS n / FAIL n».
--
-- 등장인물(커플 공간에 들어간 적 없는 일반 사용자 5명): a · b · c · d · e
--   공간1 = a 가 만든 커플(사귄 날 없음, a 가 질문에 답 1개)
--   b 는 혼자 시작한 공간(b-solo: 사귄 날 2026-02-11 · 답 1개 · 메시지 1개)을 갖고 공간1 초대를 수락 → b-solo 는 보관
--   공간2 = c 가 만든 커플 / d 는 혼자 시작한 빈 공간(d-solo: 기념일 1개)을 갖고 수락 → d-solo 는 삭제
--   공간3 = e 혼자(열린 초대) — 이미 연결된 b 가 보면 already_coupled
-- ============================================================================
do $$
declare
  a uuid; b uuid; c uuid; d uuid; e uuid;
  s1 uuid; s2 uuid; s3 uuid; bsolo uuid; dsolo uuid;
  k1 text; k2 text; k3 text;
  r record; n int; v uuid; a_nick text;
  res text := ''; fails int := 0; passes int := 0;
begin
  -- ── 준비 ───────────────────────────────────────────────────────────────────
  select array_agg(id) into strict r from (
    select u.id from public.users u
    where not u.is_admin
      and not exists (select 1 from public.space_members m join public.spaces s on s.id = m.space_id
                      where m.user_id = u.id and s.type = 'couple')
    order by u.created_at limit 5) x;
  if array_length(r.array_agg, 1) < 5 then raise exception 'RLS_TEST_RESULT: 준비 실패 — 사용자 5명 부족'; end if;
  a := r.array_agg[1]; b := r.array_agg[2]; c := r.array_agg[3]; d := r.array_agg[4]; e := r.array_agg[5];
  -- 기대 별명은 여기(postgres)서 읽는다 — b 권한으로는 RLS 때문에 a 의 users 행이 안 보인다
  select nickname into a_nick from public.users where id = a;

  k1 := upper(substr(md5(random()::text), 1, 6)); k2 := upper(substr(md5(random()::text), 1, 6)); k3 := upper(substr(md5(random()::text), 1, 6));
  insert into public.spaces (name, type, invite_code, created_by) values ('시험1', 'couple', k1, a) returning id into s1;
  insert into public.spaces (name, type, invite_code, created_by) values ('시험2', 'couple', k2, c) returning id into s2;
  insert into public.spaces (name, type, invite_code, created_by) values ('시험3', 'couple', k3, e) returning id into s3;
  insert into public.spaces (name, type, invite_code, created_by, couple_started_on)
    values ('b혼자', 'couple', upper(substr(md5(random()::text), 1, 6)), b, '2026-02-11') returning id into bsolo;
  insert into public.spaces (name, type, invite_code, created_by)
    values ('d혼자', 'couple', upper(substr(md5(random()::text), 1, 6)), d) returning id into dsolo;
  insert into public.space_members (space_id, user_id, role, color) values
    (s1, a, 'owner', '#EE8577'), (s2, c, 'owner', '#EE8577'), (s3, e, 'owner', '#EE8577'),
    (bsolo, b, 'owner', '#93C1E0'), (dsolo, d, 'owner', '#93C1E0');
  insert into public.couple_questions (id, body_ko) values (9001, '시험 질문');
  insert into public.couple_answers (space_id, question_id, user_id, body) values (s1, 9001, a, 'a 답'), (bsolo, 9001, b, 'b 먼저 답');
  insert into public.space_messages (space_id, sender_id, body) values (bsolo, b, '혼자 메모');
  insert into public.anniversaries (space_id, title, date, created_by) values (dsolo, 'd 기념일', '2026-05-05', d);

  perform set_config('role', 'authenticated', true);

  -- ── 미리보기 ───────────────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select * into r from public.preview_couple_invite(lower(k1) || ' ');
  if r.status = 'ok' and r.waiting_answers = 1 and r.inviter_nickname is not distinct from a_nick
  then passes := passes + 1; res := res || 'T1 미리보기 ok·보낸 사람·봉투 1 ok | ';
  else fails := fails + 1; res := res || 'T1 FAIL(' || coalesce(r.status, 'null') || '/' || coalesce(r.waiting_answers::text, 'null') || ') | '; end if;

  select count(*) into n from public.preview_couple_invite('ZZZZZZ');
  if n = 0 then passes := passes + 1; res := res || 'T2 없는 코드 0행 ok | ';
  else fails := fails + 1; res := res || 'T2 FAIL(' || n || ') | '; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select status into r from public.preview_couple_invite(k1);
  if r.status = 'self' then passes := passes + 1; res := res || 'T3 내 초대 self ok | ';
  else fails := fails + 1; res := res || 'T3 FAIL(' || coalesce(r.status, 'null') || ') | '; end if;

  -- ── b 수락: 혼자 공간(메시지 있음) → 답 옮김 · 보관 · 사귄 날 이어받음 ─────────────
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin
    v := public.accept_couple_invite(k1, '#93C1E0');
    if v = s1 then passes := passes + 1; res := res || 'T4 수락 ok | ';
    else fails := fails + 1; res := res || 'T4 FAIL(다른 id) | '; end if;
  exception when others then fails := fails + 1; res := res || 'T4 FAIL(' || sqlerrm || ') | '; end;

  perform set_config('role', 'none', true);
  select count(*) into n from public.couple_answers where space_id = s1;
  if n = 2 then passes := passes + 1; res := res || 'T5 먼저 남긴 답 옮김 ok | ';
  else fails := fails + 1; res := res || 'T5 FAIL(' || n || ') | '; end if;
  select count(*) into n from public.spaces where id = bsolo and couple_ended_at is not null and couple_ended_by = b;
  if n = 1 then passes := passes + 1; res := res || 'T6 기록 있는 혼자 공간 보관 ok | ';
  else fails := fails + 1; res := res || 'T6 FAIL(' || n || ') | '; end if;
  select count(*) into n from public.spaces where id = s1 and couple_started_on = '2026-02-11';
  if n = 1 then passes := passes + 1; res := res || 'T7 사귄 날 이어받음 ok | ';
  else fails := fails + 1; res := res || 'T7 FAIL | '; end if;
  select count(*) into n from public.spaces where id = s1 and invite_code_uses_count = 1;
  if n = 1 then passes := passes + 1; res := res || 'T7b 사용 횟수 +1 ok | ';
  else fails := fails + 1; res := res || 'T7b FAIL | '; end if;
  perform set_config('role', 'authenticated', true);

  -- ── d 수락: 빈 혼자 공간 → 삭제 · 기념일 옮김 ───────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated')::text, true);
  begin
    v := public.accept_couple_invite(k2, '#93C1E0');
    passes := passes + 1; res := res || 'T8 d 수락 ok | ';
  exception when others then fails := fails + 1; res := res || 'T8 FAIL(' || sqlerrm || ') | '; end;
  perform set_config('role', 'none', true);
  select count(*) into n from public.spaces where id = dsolo;
  if n = 0 then passes := passes + 1; res := res || 'T9 빈 혼자 공간 삭제 ok | ';
  else fails := fails + 1; res := res || 'T9 FAIL(남음) | '; end if;
  select count(*) into n from public.anniversaries where space_id = s2 and title = 'd 기념일';
  if n = 1 then passes := passes + 1; res := res || 'T10 기념일 옮김 ok | ';
  else fails := fails + 1; res := res || 'T10 FAIL(' || n || ') | '; end if;
  perform set_config('role', 'authenticated', true);

  -- ── 막혀야 하는 것 ─────────────────────────────────────────────────────────
  -- e 가 꽉 찬 공간1 보기·수락
  perform set_config('request.jwt.claims', json_build_object('sub', e, 'role', 'authenticated')::text, true);
  select status into r from public.preview_couple_invite(k1);
  if r.status = 'full' then passes := passes + 1; res := res || 'T11 꽉 찬 공간 full ok | ';
  else fails := fails + 1; res := res || 'T11 FAIL(' || coalesce(r.status, 'null') || ') | '; end if;
  begin
    v := public.accept_couple_invite(k1, '#93C1E0');
    fails := fails + 1; res := res || 'T11b FAIL(셋째가 들어감) | ';
  exception when others then
    if sqlerrm = 'couple_space_full' then passes := passes + 1; res := res || 'T11b 셋째 막힘 ok | ';
    else fails := fails + 1; res := res || 'T11b FAIL(' || sqlerrm || ') | '; end if;
  end;

  -- 이미 연결된 b 가 공간3(열린 초대) 보기·수락
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select status into r from public.preview_couple_invite(k3);
  if r.status = 'already_coupled' then passes := passes + 1; res := res || 'T12 이미 연결됨 표시 ok | ';
  else fails := fails + 1; res := res || 'T12 FAIL(' || coalesce(r.status, 'null') || ') | '; end if;
  begin
    v := public.accept_couple_invite(k3, '#93C1E0');
    fails := fails + 1; res := res || 'T12b FAIL(두 커플에 들어감) | ';
  exception when others then
    if sqlerrm = 'already_coupled' then passes := passes + 1; res := res || 'T12b 두 번째 커플 막힘 ok | ';
    else fails := fails + 1; res := res || 'T12b FAIL(' || sqlerrm || ') | '; end if;
  end;

  -- owner a 가 앱에서 직접 끊김 칸을 바꾸기 → 막힘 · 사귄 날은 고칠 수 있음
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin
    update public.spaces set couple_ended_at = now() where id = s1;
    fails := fails + 1; res := res || 'T13 FAIL(끊김 칸 직접 수정됨) | ';
  exception when others then
    if sqlstate = '42501' then passes := passes + 1; res := res || 'T13 끊김 칸 직접 수정 막힘 ok | ';
    else fails := fails + 1; res := res || 'T13 FAIL(' || sqlerrm || ') | '; end if;
  end;
  begin
    update public.spaces set couple_started_on = '2026-02-12' where id = s1;
    get diagnostics n = row_count;
    if n = 1 then passes := passes + 1; res := res || 'T14 사귄 날 수정 ok | ';
    else fails := fails + 1; res := res || 'T14 FAIL(0줄) | '; end if;
  exception when others then fails := fails + 1; res := res || 'T14 FAIL(' || sqlerrm || ') | '; end;

  -- 끊긴 공간 초대
  perform set_config('role', 'none', true);
  update public.spaces set couple_ended_at = now() where id = s3;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  select status into r from public.preview_couple_invite(k3);
  if r.status = 'ended' then passes := passes + 1; res := res || 'T15 끊긴 공간 ended ok | ';
  else fails := fails + 1; res := res || 'T15 FAIL(' || coalesce(r.status, 'null') || ') | '; end if;

  -- 로그인 안 한 사람
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  begin
    select count(*) into n from public.preview_couple_invite(k1);
    fails := fails + 1; res := res || 'T16 FAIL(anon 실행됨) | ';
  exception when others then
    if sqlstate = '42501' then passes := passes + 1; res := res || 'T16 anon 막힘 ok | ';
    else fails := fails + 1; res := res || 'T16 FAIL(' || sqlerrm || ') | '; end if;
  end;

  perform set_config('role', 'none', true);
  raise exception 'RLS_TEST_RESULT: PASS % / FAIL % :: %', passes, fails, res;
end;
$$;
