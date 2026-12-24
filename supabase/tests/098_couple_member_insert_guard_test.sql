-- ============================================================================
-- 098 커플 공간 구성원 추가 권한 시험 (2026-12-24)
-- 쓰는 법: 098 본문 뒤에 붙여 한 요청으로 보낸다(이미 적용했으면 이 파일만). 끝 예외로 전부 되돌린다.
-- 등장인물(커플 공간에 들어간 적 없는 사용자): a 부르는 사람 · b 초대받은 사람
-- ============================================================================
do $$
declare
  ids uuid[]; a uuid; b uuid; s uuid; g uuid; k text; n int; ok boolean; st text := '';
  res text := ''; fails int := 0; passes int := 0;
begin
  select array_agg(id) into ids from (
    select u.id from public.users u
    where not u.is_admin
      and not exists (select 1 from public.space_members m join public.spaces x on x.id = m.space_id
                      where m.user_id = u.id and x.type = 'couple')
    order by u.created_at limit 2) x;
  if coalesce(array_length(ids, 1), 0) < 2 then raise exception 'RLS_TEST_RESULT: 준비 실패 — 사용자 부족'; end if;
  a := ids[1]; b := ids[2];

  -- T1 앱의 createSpace: 새 커플 공간과 내 자리
  k := public._new_invite_code();
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin
    insert into public.spaces (name, type, invite_code, created_by) values ('시험', 'couple', k, a) returning id into s;
    insert into public.space_members (space_id, user_id, role, color) values (s, a, 'owner', '#EE8577') returning space_id into s;
    ok := s is not null;
  exception when others then ok := false; st := sqlerrm; end;
  if ok then passes := passes + 1; res := res || 'T1 내 자리 ok | '; else fails := fails + 1; res := res || 'T1 FAIL(' || st || ') | '; end if;

  -- T2 상대 자리는 직접 넣을 수 없다
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin
    insert into public.space_members (space_id, user_id, role, color) values (s, b, 'member', '#93C1E0');
    ok := false;
  exception when insufficient_privilege then ok := true; end;
  perform set_config('role', 'none', true);
  select count(*) into n from public.space_members where space_id = s;
  if ok and n = 1 then passes := passes + 1; res := res || 'T2 상대 자리 직접 추가 막힘 ok | '; else fails := fails + 1; res := res || 'T2 FAIL(' || n || ') | '; end if;

  -- T3 정상 길: 수락 → 확인 → 연결
  perform set_config('role', 'authenticated', true);
  begin
    perform public.accept_couple_invite(k, '#93C1E0');
    perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
    ok := public.answer_couple_join(b, true);
  exception when others then ok := false; st := sqlerrm; end;
  perform set_config('role', 'none', true);
  select count(*) into n from public.space_members where space_id = s;
  if ok and n = 2 then passes := passes + 1; res := res || 'T3 수락·확인 연결 ok | '; else fails := fails + 1; res := res || 'T3 FAIL(' || n || '/' || st || ') | '; end if;

  -- T4 그룹 공간은 전과 같다
  insert into public.spaces (name, type, invite_code, created_by) values ('시험', 'group', public._new_invite_code(), a) returning id into g;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin
    insert into public.space_members (space_id, user_id, role, color) values (g, b, 'member', '#93C1E0');
    ok := true;
  exception when others then ok := false; st := sqlerrm; end;
  if ok then passes := passes + 1; res := res || 'T4 그룹 그대로 ok | '; else fails := fails + 1; res := res || 'T4 FAIL(' || st || ') | '; end if;

  perform set_config('role', 'none', true);
  raise exception 'RLS_TEST_RESULT: PASS % / FAIL % :: %', passes, fails, res;
end;
$$;
