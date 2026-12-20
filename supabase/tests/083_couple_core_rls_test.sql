-- ============================================================================
-- 083 커플 2.0 RLS 시험 (2026-12-20)
--
-- 쓰는 법: 083_couple_core.sql 본문 뒤에 이 파일을 붙여 «한 번의 요청»으로 Management API 에 보낸다.
--   (여러 문장을 한 요청으로 보내면 한 트랜잭션으로 돈다.)
--   맨 끝에서 일부러 예외를 내므로 마이그레이션·시험 데이터가 전부 되돌려지고, 결과는 오류 메시지로 받는다.
--   → 운영 DB 에 흔적이 남지 않는다. 결과 판정: 메시지의 «FAIL 0».
--
-- 등장인물: A(pro) · B(무료) = 시험용 커플 S / C(무료) = 남. 사용자 행은 고치지 않는다(이미 pro 인 사람을 A 로 고름).
-- 역할 전환: set_config('role') + request.jwt.claims(sub) — PostgREST 가 요청마다 하는 것과 같다.
-- ============================================================================
do $$
declare
  a uuid; b uuid; c uuid; s uuid;
  n int; v text;
  res text := ''; fails int := 0; passes int := 0;
begin
  -- ── 준비(postgres 권한) ────────────────────────────────────────────────────
  select id into a from public.users where subscription_plan = 'pro'  and not is_admin order by created_at limit 1;
  select id into b from public.users where subscription_plan = 'free' and not is_admin order by created_at limit 1;
  select id into c from public.users where subscription_plan = 'free' and not is_admin and id <> b order by created_at limit 1;
  if a is null or b is null or c is null then
    raise exception 'RLS_TEST_RESULT: 준비 실패 — 시험용 사용자 3명을 못 골랐다';
  end if;

  insert into public.spaces (name, type, invite_code, created_by)
  -- 초대 코드는 invite_code_format 검사(대문자·숫자 6자)를 맞춘다
  values ('RLS 시험', 'couple', upper(substr(md5(random()::text), 1, 6)), a)
  returning id into s;
  insert into public.space_members (space_id, user_id, role, color)
  values (s, a, 'owner', '#EE8577'), (s, b, 'member', '#93C1E0');
  insert into public.couple_questions (id, body_ko) values (9001, '시험 질문 1'), (9002, '시험 질문 2');

  perform set_config('role', 'authenticated', true);

  -- ── A: 질문 9001 에 답 ─────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin
    insert into public.couple_answers (space_id, question_id, user_id, body) values (s, 9001, a, 'A 의 답');
    passes := passes + 1; res := res || 'T1 A 답 쓰기 ok | ';
  exception when others then fails := fails + 1; res := res || 'T1 FAIL(' || sqlerrm || ') | '; end;

  -- ── B: 답하기 전에는 A 답이 안 보이고, 답한 뒤에는 보인다 ────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.couple_answers where space_id = s;
  if n = 0 then passes := passes + 1; res := res || 'T2 답 전 상대 답 가림 ok | ';
  else fails := fails + 1; res := res || 'T2 FAIL(보임 ' || n || ') | '; end if;

  begin
    insert into public.couple_answers (space_id, question_id, user_id, body) values (s, 9001, b, 'B 의 답');
    select count(*) into n from public.couple_answers where space_id = s;
    if n = 2 then passes := passes + 1; res := res || 'T3 답 뒤 둘 다 보임 ok | ';
    else fails := fails + 1; res := res || 'T3 FAIL(' || n || '줄) | '; end if;
  exception when others then fails := fails + 1; res := res || 'T3 FAIL(' || sqlerrm || ') | '; end;

  -- B 가 A 이름으로 답 쓰기 → 막혀야 함
  begin
    insert into public.couple_answers (space_id, question_id, user_id, body) values (s, 9002, a, '사칭');
    fails := fails + 1; res := res || 'T3b FAIL(남 이름으로 써짐) | ';
  exception when others then
    if sqlstate = '42501' then passes := passes + 1; res := res || 'T3b 사칭 막힘 ok | ';
    else fails := fails + 1; res := res || 'T3b FAIL(다른 이유 ' || sqlstate || ': ' || sqlerrm || ') | '; end if;
  end;

  -- ── C(남): 아무것도 안 보이고 못 쓴다 ──────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  select count(*) into n from public.couple_answers where space_id = s;
  if n = 0 then passes := passes + 1; res := res || 'T4 남은 답 못 봄 ok | ';
  else fails := fails + 1; res := res || 'T4 FAIL(' || n || ') | '; end if;
  begin
    insert into public.couple_answers (space_id, question_id, user_id, body) values (s, 9001, c, '끼어들기');
    fails := fails + 1; res := res || 'T4b FAIL(남이 답 씀) | ';
  exception when others then
    if sqlstate = '42501' then passes := passes + 1; res := res || 'T4b 남 쓰기 막힘 ok | ';
    else fails := fails + 1; res := res || 'T4b FAIL(다른 이유 ' || sqlstate || ': ' || sqlerrm || ') | '; end if;
  end;

  -- ── 사진 ───────────────────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin
    insert into public.couple_photos (space_id, uploaded_by, storage_path) values (s, a, s::text || '/photos/a.jpg');
    passes := passes + 1; res := res || 'T5 사진 올리기 ok | ';
  exception when others then fails := fails + 1; res := res || 'T5 FAIL(' || sqlerrm || ') | '; end;
  begin
    insert into public.couple_photos (space_id, uploaded_by, storage_path) values (s, a, gen_random_uuid()::text || '/photos/x.jpg');
    fails := fails + 1; res := res || 'T5b FAIL(남의 폴더 경로가 들어감) | ';
  exception when others then
    if sqlstate = '23514' then passes := passes + 1; res := res || 'T5b 남 폴더 경로 막힘 ok | ';
    else fails := fails + 1; res := res || 'T5b FAIL(다른 이유 ' || sqlstate || ': ' || sqlerrm || ') | '; end if;
  end;

  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  select count(*) into n from public.couple_photos where space_id = s;
  if n = 0 then passes := passes + 1; res := res || 'T6 남은 사진 못 봄 ok | ';
  else fails := fails + 1; res := res || 'T6 FAIL(' || n || ') | '; end if;

  -- ── 손글씨 ─────────────────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin
    insert into public.couple_drawings (space_id, sender_id, strokes) values (s, b, '[[1,2,3,4]]'::jsonb);
    passes := passes + 1; res := res || 'T6b 손글씨 보내기 ok | ';
  exception when others then fails := fails + 1; res := res || 'T6b FAIL(' || sqlerrm || ') | '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select count(*) into n from public.couple_drawings where space_id = s;
  if n = 1 then passes := passes + 1; res := res || 'T6c 상대 손글씨 보임 ok | ';
  else fails := fails + 1; res := res || 'T6c FAIL(' || n || ') | '; end if;

  -- ── 위치: A 만 켬 → B 는 A 를 보고, A 는 B 를 못 봄(B 줄 없음), C 는 못 봄 ──────
  begin
    insert into public.couple_locations (user_id, space_id, sharing_enabled, lat, lng, accuracy_m, located_at)
    values (a, s, true, 37.5, 127.0, 10, now());
    passes := passes + 1; res := res || 'T7 위치 올리기 ok | ';
  exception when others then fails := fails + 1; res := res || 'T7 FAIL(' || sqlerrm || ') | '; end;

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.couple_locations where user_id = a;
  if n = 1 then passes := passes + 1; res := res || 'T7b 한쪽만 켜도 상대가 봄 ok | ';
  else fails := fails + 1; res := res || 'T7b FAIL(' || n || ') | '; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  select count(*) into n from public.couple_locations where user_id = a;
  if n = 0 then passes := passes + 1; res := res || 'T7c 남은 위치 못 봄 ok | ';
  else fails := fails + 1; res := res || 'T7c FAIL(' || n || ') | '; end if;

  -- 끄면서 좌표를 남기면 막혀야 함
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin
    update public.couple_locations set sharing_enabled = false where user_id = a;
    fails := fails + 1; res := res || 'T8 FAIL(끈 뒤에도 좌표 남음) | ';
  exception when others then
    if sqlstate = '23514' then passes := passes + 1; res := res || 'T8 끄면 좌표 지우기 강제 ok | ';
    else fails := fails + 1; res := res || 'T8 FAIL(다른 이유 ' || sqlstate || ': ' || sqlerrm || ') | '; end if;
  end;

  -- ── Pro 공유 ───────────────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  v := public.couple_effective_plan(b);
  if v = 'pro' then passes := passes + 1; res := res || 'T9 상대 pro → 나도 pro ok | ';
  else fails := fails + 1; res := res || 'T9 FAIL(' || coalesce(v, 'null') || ') | '; end if;
  begin
    v := public.couple_effective_plan(a);
    fails := fails + 1; res := res || 'T9b FAIL(남의 요금제 조회됨) | ';
  exception when others then
    if sqlstate = '42501' then passes := passes + 1; res := res || 'T9b 남 요금제 조회 막힘 ok | ';
    else fails := fails + 1; res := res || 'T9b FAIL(다른 이유 ' || sqlstate || ': ' || sqlerrm || ') | '; end if;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  v := public.couple_effective_plan(c);
  if v = 'free' then passes := passes + 1; res := res || 'T9c 남은 free ok | ';
  else fails := fails + 1; res := res || 'T9c FAIL(' || coalesce(v, 'null') || ') | '; end if;

  -- ── 저장소(couple-media) ───────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin
    insert into storage.objects (bucket_id, name, owner_id) values ('couple-media', s::text || '/photos/t.jpg', a::text);
    passes := passes + 1; res := res || 'T10 파일 올리기 ok | ';
  exception when others then fails := fails + 1; res := res || 'T10 FAIL(' || sqlerrm || ') | '; end;
  begin
    insert into storage.objects (bucket_id, name, owner_id) values ('couple-media', s::text || '/etc/z.jpg', a::text);
    fails := fails + 1; res := res || 'T10b FAIL(정해진 폴더 밖에 써짐) | ';
  exception when others then
    if sqlstate = '42501' then passes := passes + 1; res := res || 'T10b 폴더 밖 막힘 ok | ';
    else fails := fails + 1; res := res || 'T10b FAIL(다른 이유 ' || sqlstate || ': ' || sqlerrm || ') | '; end if;
  end;

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from storage.objects where bucket_id = 'couple-media' and name like s::text || '/%';
  if n = 1 then passes := passes + 1; res := res || 'T10c 상대 파일 보임 ok | ';
  else fails := fails + 1; res := res || 'T10c FAIL(' || n || ') | '; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  select count(*) into n from storage.objects where bucket_id = 'couple-media' and name like s::text || '/%';
  if n = 0 then passes := passes + 1; res := res || 'T10d 남은 파일 못 봄 ok | ';
  else fails := fails + 1; res := res || 'T10d FAIL(' || n || ') | '; end if;
  begin
    insert into storage.objects (bucket_id, name, owner_id) values ('couple-media', s::text || '/photos/c.jpg', c::text);
    fails := fails + 1; res := res || 'T10e FAIL(남이 파일 올림) | ';
  exception when others then
    if sqlstate = '42501' then passes := passes + 1; res := res || 'T10e 남 올리기 막힘 ok | ';
    else fails := fails + 1; res := res || 'T10e FAIL(다른 이유 ' || sqlstate || ': ' || sqlerrm || ') | '; end if;
  end;

  -- ── 연결 끊김(90일 보관): 읽기는 되고, 쓰기·위치·Pro 공유는 멈춘다 ──────────────
  perform set_config('role', 'none', true);   -- postgres 로 돌아가 끊김 표시
  update public.spaces set couple_ended_at = now(), couple_ended_by = a where id = s;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);

  select count(*) into n from public.couple_answers where space_id = s;
  if n = 2 then passes := passes + 1; res := res || 'T11 끊긴 뒤에도 답 읽기(내보내기) ok | ';
  else fails := fails + 1; res := res || 'T11 FAIL(' || n || ') | '; end if;
  select count(*) into n from public.couple_locations where user_id = a;
  if n = 0 then passes := passes + 1; res := res || 'T11b 끊긴 뒤 위치 안 보임 ok | ';
  else fails := fails + 1; res := res || 'T11b FAIL(' || n || ') | '; end if;
  begin
    insert into public.couple_photos (space_id, uploaded_by, storage_path) values (s, b, s::text || '/photos/late.jpg');
    fails := fails + 1; res := res || 'T11c FAIL(끊긴 뒤 사진 올라감) | ';
  exception when others then
    if sqlstate = '42501' then passes := passes + 1; res := res || 'T11c 끊긴 뒤 쓰기 막힘 ok | ';
    else fails := fails + 1; res := res || 'T11c FAIL(다른 이유 ' || sqlstate || ': ' || sqlerrm || ') | '; end if;
  end;
  v := public.couple_effective_plan(b);
  if v = 'free' then passes := passes + 1; res := res || 'T11d 끊긴 뒤 Pro 공유 끝 ok | ';
  else fails := fails + 1; res := res || 'T11d FAIL(' || coalesce(v, 'null') || ') | '; end if;

  -- ── 로그인 안 한 사람(anon) ────────────────────────────────────────────────
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  begin
    select count(*) into n from public.couple_answers;
    fails := fails + 1; res := res || 'T12 FAIL(anon 이 ' || n || '줄 읽음 — 권한 회수 안 됨) | ';
  exception when others then
    if sqlstate = '42501' then passes := passes + 1; res := res || 'T12 anon 막힘 ok | ';
    else fails := fails + 1; res := res || 'T12 FAIL(다른 이유 ' || sqlstate || ': ' || sqlerrm || ') | '; end if;
  end;

  perform set_config('role', 'none', true);
  -- 일부러 예외 → 이 요청의 모든 변경(마이그레이션 포함)이 되돌려진다
  raise exception 'RLS_TEST_RESULT: PASS % / FAIL % :: %', passes, fails, res;
end;
$$;
