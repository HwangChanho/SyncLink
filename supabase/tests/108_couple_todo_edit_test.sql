-- 108 할 일 고치기·지우기 시험 (2026-12-30) — 108 본문 뒤에 붙여 한 요청으로 보낸다. 끝에서 예외로 전부 되돌린다.
do $$
declare
  a uuid; b uuid; c uuid; ids uuid[]; s uuid; shared uuid; private_todo uuid; note uuid;
  n int; v text; res text := ''; fails int := 0; passes int := 0;
begin
  select array_agg(id) into ids from (
    select u.id from public.users u
    where not u.is_admin and not exists (select 1 from public.space_members m join public.spaces sp on sp.id = m.space_id
                                         where m.user_id = u.id and sp.type = 'couple')
    order by u.created_at limit 3) x;
  if coalesce(array_length(ids, 1), 0) < 3 then raise exception 'RLS_TEST_RESULT: 준비 실패 — 사용자 3명 부족'; end if;
  a := ids[1]; b := ids[2]; c := ids[3];
  insert into public.spaces (name, type, invite_code, created_by) values ('시험', 'couple', upper(substr(md5(random()::text), 1, 6)), a) returning id into s;
  insert into public.space_members (space_id, user_id, role, color) values (s, a, 'owner', '#EE8577'), (s, b, 'member', '#93C1E0');
  insert into public.todos (user_id, space_id, title, content_type) values (a, s, '같이', 'todo') returning id into shared;
  insert into public.todos (user_id, title, content_type) values (a, '혼자', 'todo') returning id into private_todo;
  insert into public.todos (user_id, space_id, title, content_type) values (a, s, '노트', 'note') returning id into note;

  perform set_config('role', 'authenticated', true);
  -- 상대가 공유된 할 일을 고친다
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.edit_couple_todo(shared, ' 고침 ', '2027-01-05', null);
  select title || '/' || due_date into v from public.todos where id = shared;
  if v = '고침/2027-01-05' then passes := passes + 1; res := res || 'T1 상대가 고침 ok | '; else fails := fails + 1; res := res || 'T1 FAIL ' || coalesce(v, 'null') || ' | '; end if;
  -- 상대의 혼자 할 일·노트는 못 건드린다
  begin
    perform public.edit_couple_todo(private_todo, 'x', null, null); fails := fails + 1; res := res || 'T2 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T2 혼자 할 일 막힘 ok | '; end;
  begin
    perform public.delete_couple_todo(note); fails := fails + 1; res := res || 'T3 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T3 노트 막힘 ok | '; end;
  -- 남은 못 한다
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin
    perform public.delete_couple_todo(shared); fails := fails + 1; res := res || 'T4 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T4 남 막힘 ok | '; end;
  -- 빈 제목
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin
    perform public.edit_couple_todo(shared, '  ', null, null); fails := fails + 1; res := res || 'T5 FAIL | ';
  exception when invalid_parameter_value then passes := passes + 1; res := res || 'T5 빈 제목 막힘 ok | '; end;
  -- 만든 사람은 혼자 할 일도, 상대는 공유된 것을 지운다. 이미 지운 것은 조용히 끝난다
  perform public.delete_couple_todo(private_todo);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.delete_couple_todo(shared);
  perform public.delete_couple_todo(shared);
  perform set_config('role', 'none', true);
  select count(*) into n from public.todos where id in (private_todo, shared);
  if n = 0 then passes := passes + 1; res := res || 'T6 지우기 ok | '; else fails := fails + 1; res := res || 'T6 FAIL ' || n || ' | '; end if;
  -- 로그인 안 함
  if not has_function_privilege('anon', 'public.edit_couple_todo(uuid,text,date,timestamptz)', 'execute')
     and not has_function_privilege('anon', 'public.delete_couple_todo(uuid)', 'execute')
  then passes := passes + 1; res := res || 'T7 로그인 안 하면 막힘 ok | '; else fails := fails + 1; res := res || 'T7 FAIL | '; end if;
  raise exception 'RLS_TEST_RESULT: 통과 % 실패 % — %', passes, fails, res;
end $$;
