-- ============================================================================
-- 089 탈퇴할 때 남은 사람의 기록 지키기 시험 (2026-12-21)
--
-- 쓰는 법: 089_couple_account_delete.sql 본문 뒤에 이 파일을 붙여 한 요청으로 보낸다.
--   맨 끝에서 일부러 예외를 내 전부 되돌린다 — 결과는 메시지의 «PASS n / FAIL n».
-- 등장인물: a 가 만든 공간 s1 에 b 가 상대 · a 혼자인 공간 s2 · c 가 만든 공간 s3 에 b 가 이미 끊긴 상대
-- 탈퇴 함수가 하는 일(공간·사용자 행 지우기)을 같은 순서로 흉내 낸다.
-- ============================================================================
do $$
declare
  a uuid; b uuid; c uuid; s1 uuid; s2 uuid; s3 uuid; q int;
  ids uuid[]; paths text[]; n int; v_ended timestamptz; v_owner uuid;
  res text := ''; fails int := 0; passes int := 0;
begin
  select array_agg(id) into ids from (
    select u.id from public.users u
    where not u.is_admin
      and not exists (select 1 from public.space_members m join public.spaces s on s.id = m.space_id
                      where m.user_id = u.id and s.type = 'couple')
    order by u.created_at limit 3) x;
  if array_length(ids, 1) < 3 then raise exception 'RLS_TEST_RESULT: 준비 실패 — 사용자 3명 부족'; end if;
  a := ids[1]; b := ids[2]; c := ids[3];
  select id into q from public.couple_questions order by id limit 1;

  insert into public.spaces (name, type, invite_code, created_by)
    values ('시험1', 'couple', upper(substr(md5(random()::text), 1, 6)), a) returning id into s1;
  insert into public.spaces (name, type, invite_code, created_by)
    values ('시험2', 'couple', upper(substr(md5(random()::text), 1, 6)), a) returning id into s2;
  insert into public.spaces (name, type, invite_code, created_by)
    values ('시험3', 'couple', upper(substr(md5(random()::text), 1, 6)), c) returning id into s3;
  insert into public.space_members (space_id, user_id, role, color) values
    (s1, a, 'owner', '#EE8577'), (s1, b, 'member', '#93C1E0'), (s2, a, 'owner', '#EE8577'),
    (s3, c, 'owner', '#EE8577'), (s3, b, 'member', '#93C1E0');
  insert into public.couple_photos (space_id, uploaded_by, taken_on, storage_path) values
    (s1, a, current_date, s1 || '/photos/a.jpg'), (s1, b, current_date, s1 || '/photos/b.jpg');
  if q is not null then
    insert into public.couple_answers (space_id, question_id, user_id, body) values (s1, q, a, '가'), (s1, q, b, '나');
  end if;
  update public.spaces set couple_ended_at = now() - interval '10 days' where id = s3;

  -- ── 앱 회원은 부를 수 없다 ─────────────────────────────────────────────────
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin
    perform public.leave_couples_for_account_delete(a);
    fails := fails + 1; res := res || 'T1 FAIL(회원이 부름) | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T1 회원 호출 막힘 ok | ';
  end;

  -- ── a 탈퇴 ────────────────────────────────────────────────────────────────
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  select array_agg(x) into paths from public.leave_couples_for_account_delete(a) x;
  if paths = array[s1 || '/photos/a.jpg'] then passes := passes + 1; res := res || 'T2 떠난 사람 파일만 ok | ';
  else fails := fails + 1; res := res || 'T2 FAIL(' || coalesce(paths::text, 'null') || ') | '; end if;

  perform set_config('role', 'none', true);
  select couple_ended_at, created_by into v_ended, v_owner from public.spaces where id = s1;
  if v_ended is not null and v_owner = b then passes := passes + 1; res := res || 'T3 끊김·주인 넘김 ok | '; else fails := fails + 1; res := res || 'T3 FAIL | '; end if;
  select count(*) into n from public.space_members where space_id = s1 and user_id = b and role = 'owner';
  if n = 1 then passes := passes + 1; res := res || 'T4 남은 사람 owner ok | '; else fails := fails + 1; res := res || 'T4 FAIL | '; end if;
  select created_by into v_owner from public.spaces where id = s2;
  if v_owner = a then passes := passes + 1; res := res || 'T5 혼자인 공간은 그대로 ok | '; else fails := fails + 1; res := res || 'T5 FAIL | '; end if;

  perform public.leave_couples_for_account_delete(a);
  select count(*) into n from public.spaces where id = s1 and couple_ended_at = v_ended and created_by = b;
  if n = 1 then passes := passes + 1; res := res || 'T6 두 번 불러도 같음 ok | '; else fails := fails + 1; res := res || 'T6 FAIL | '; end if;

  delete from public.space_members where user_id = a;
  delete from public.spaces where created_by = a;
  delete from public.couple_photos where uploaded_by = a;
  delete from public.couple_answers where user_id = a;
  select count(*) into n from public.spaces where id = s2;
  if n = 0 then passes := passes + 1; res := res || 'T7 혼자인 공간 지워짐 ok | '; else fails := fails + 1; res := res || 'T7 FAIL | '; end if;

  -- 남은 사람(b)이 자기 사진·답을 그대로 읽는다
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.couple_photos where space_id = s1;
  if n = 1 then passes := passes + 1; res := res || 'T8 남은 사람 사진 읽기 ok | '; else fails := fails + 1; res := res || 'T8 FAIL(' || n || ') | '; end if;
  select count(*) into n from public.couple_answers where space_id = s1;
  if q is null or n = 1 then passes := passes + 1; res := res || 'T9 남은 사람 답 읽기 ok | '; else fails := fails + 1; res := res || 'T9 FAIL(' || n || ') | '; end if;

  -- ── 이미 끊긴 공간의 주인(c) 탈퇴 — 끊긴 시각은 그대로여야 90일이 늘지 않는다 ──
  perform set_config('role', 'service_role', true);
  perform public.leave_couples_for_account_delete(c);
  perform set_config('role', 'none', true);
  select couple_ended_at, created_by into v_ended, v_owner from public.spaces where id = s3;
  if v_owner = b and v_ended < now() - interval '9 days' then passes := passes + 1; res := res || 'T10 끊긴 시각 유지 ok | '; else fails := fails + 1; res := res || 'T10 FAIL | '; end if;

  -- 남은 사람은 새 사람과 다시 연결할 수 있다(연결 중인 커플이 없다)
  select count(*) into n from public.space_members m join public.spaces s on s.id = m.space_id
    where m.user_id = b and s.type = 'couple' and s.couple_ended_at is null;
  if n = 0 then passes := passes + 1; res := res || 'T11 새로 연결 가능 ok | '; else fails := fails + 1; res := res || 'T11 FAIL | '; end if;

  raise exception 'RLS_TEST_RESULT: PASS % / FAIL % :: %', passes, fails, res;
end;
$$;
