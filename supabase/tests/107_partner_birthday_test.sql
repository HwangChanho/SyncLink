-- 107 상대 생일 시험 (2026-12-30) — 107 본문 뒤에 붙여 한 요청으로 보낸다. 끝에서 예외로 전부 되돌린다.
do $$
declare
  a uuid; b uuid; c uuid; ids uuid[]; s0 uuid; s1 uuid; n int; res text := ''; fails int := 0; passes int := 0;
begin
  select array_agg(id) into ids from (
    select u.id from public.users u
    where not u.is_admin and not exists (select 1 from public.space_members m join public.spaces s on s.id = m.space_id
                                         where m.user_id = u.id and s.type = 'couple')
    order by u.created_at limit 3) x;
  if coalesce(array_length(ids, 1), 0) < 3 then raise exception 'RLS_TEST_RESULT: 준비 실패 — 사용자 3명 부족'; end if;
  a := ids[1]; b := ids[2]; c := ids[3];
  -- a 혼자 기다리는 자리(s0)와 a·b 가 연결된 자리(s1)
  insert into public.spaces (name, type, invite_code, created_by) values ('시험0', 'couple', upper(substr(md5(random()::text), 1, 6)), a) returning id into s0;
  insert into public.spaces (name, type, invite_code, created_by) values ('시험1', 'couple', upper(substr(md5(random()::text), 1, 6)), b) returning id into s1;
  insert into public.space_members (space_id, user_id, role, color) values
    (s0, a, 'owner', '#EE8577'), (s1, b, 'owner', '#93C1E0'), (s1, a, 'member', '#EE8577');

  -- 혼자일 때 넣기 · 옛 앱처럼 칸 없이 넣으면 거짓
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.anniversaries (space_id, title, date, created_by, partner_birthday) values (s0, '상대 생일', '1998-03-05', a, true);
  insert into public.anniversaries (space_id, title, date, created_by) values (s0, '여행', '2026-05-01', a);
  select count(*) into n from public.anniversaries where space_id = s0 and partner_birthday;
  if n = 1 then passes := passes + 1; res := res || 'T1 혼자 넣기·기본값 ok | '; else fails := fails + 1; res := res || 'T1 FAIL ' || n || ' | '; end if;

  -- 연결될 때 자리를 옮겨도 표시가 남고 상대에게 보인다
  perform set_config('role', 'none', true);
  update public.anniversaries set space_id = s1 where space_id = s0;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.anniversaries where space_id = s1 and partner_birthday and created_by = a;
  if n = 1 then passes := passes + 1; res := res || 'T2 옮긴 뒤 상대에게 보임 ok | '; else fails := fails + 1; res := res || 'T2 FAIL ' || n || ' | '; end if;
  -- 상대는 지우지 못한다
  delete from public.anniversaries where space_id = s1 and created_by = a;
  get diagnostics n = row_count;
  if n = 0 then passes := passes + 1; res := res || 'T3 남의 것 못 지움 ok | '; else fails := fails + 1; res := res || 'T3 FAIL | '; end if;
  -- 남은 못 보고 못 넣는다
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  select count(*) into n from public.anniversaries where space_id = s1;
  begin
    insert into public.anniversaries (space_id, title, date, created_by, partner_birthday) values (s1, 'x', '1998-03-05', c, true);
    fails := fails + 1; res := res || 'T4 FAIL 넣어짐 | ';
  exception when insufficient_privilege then
    if n = 0 then passes := passes + 1; res := res || 'T4 남은 못 봄·못 넣음 ok | '; else fails := fails + 1; res := res || 'T4 FAIL 보임 | '; end if;
  end;
  raise exception 'RLS_TEST_RESULT: 통과 % 실패 % — %', passes, fails, res;
end $$;
