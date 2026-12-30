-- 110 디데이 시험 (2026-12-30) — 110 본문 뒤에 붙여 한 요청으로 보낸다. 끝에서 예외로 전부 되돌린다.
do $$
declare
  a uuid; b uuid; ids uuid[]; s1 uuid; d uuid; n int; res text := ''; fails int := 0; passes int := 0;
begin
  select array_agg(id) into ids from (
    select u.id from public.users u
    where not u.is_admin and not exists (select 1 from public.space_members m join public.spaces s on s.id = m.space_id
                                         where m.user_id = u.id and s.type = 'couple')
    order by u.created_at limit 2) x;
  if coalesce(array_length(ids, 1), 0) < 2 then raise exception 'RLS_TEST_RESULT: 준비 실패 — 사용자 2명 부족'; end if;
  a := ids[1]; b := ids[2];
  insert into public.spaces (name, type, invite_code, created_by) values ('시험', 'couple', upper(substr(md5(random()::text), 1, 6)), a) returning id into s1;
  insert into public.space_members (space_id, user_id, role, color) values (s1, a, 'owner', '#EE8577'), (s1, b, 'member', '#93C1E0');

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  -- 옛 앱처럼 새 칸 없이 넣기
  insert into public.anniversaries (space_id, title, date, created_by) values (s1, '여행', '2026-05-01', a) returning id into d;
  select count(*) into n from public.anniversaries where id = d and icon = 'heart' and remind_days = '{0,7}' and not repeat_monthly;
  if n = 1 then passes := passes + 1; res := res || 'T1 기본값 ok | '; else fails := fails + 1; res := res || 'T1 FAIL | '; end if;
  -- 넣은 사람은 고친다
  update public.anniversaries set title = '첫 여행', repeat_yearly = false, repeat_monthly = true, icon = 'airplane', remind_days = '{1}' where id = d;
  get diagnostics n = row_count;
  if n = 1 then passes := passes + 1; res := res || 'T2 고치기 ok | '; else fails := fails + 1; res := res || 'T2 FAIL | '; end if;
  -- 넣은 사람·공간은 못 바꾼다
  begin
    update public.anniversaries set created_by = b where id = d;
    fails := fails + 1; res := res || 'T3 FAIL 바뀜 | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T3 넣은 사람 못 바꿈 ok | '; end;
  begin
    update public.anniversaries set space_id = s1 where id = d;
    fails := fails + 1; res := res || 'T4 FAIL 바뀜 | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T4 공간 못 바꿈 ok | '; end;
  -- 매달·매년 함께, 없는 알림 때는 거절
  begin
    update public.anniversaries set repeat_yearly = true where id = d;
    fails := fails + 1; res := res || 'T5 FAIL | ';
  exception when check_violation then passes := passes + 1; res := res || 'T5 반복 하나만 ok | '; end;
  begin
    update public.anniversaries set remind_days = '{2}' where id = d;
    fails := fails + 1; res := res || 'T6 FAIL | ';
  exception when check_violation then passes := passes + 1; res := res || 'T6 알림 때 ok | '; end;
  -- 상대는 보지만 못 고친다
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  update public.anniversaries set title = 'x' where id = d;
  get diagnostics n = row_count;
  if n = 0 and exists (select 1 from public.anniversaries where id = d) then passes := passes + 1; res := res || 'T7 상대는 못 고침 ok | ';
  else fails := fails + 1; res := res || 'T7 FAIL | '; end if;
  -- 공간에서 나간 뒤에는 넣은 사람도 못 고친다
  perform set_config('role', 'none', true);
  delete from public.space_members where space_id = s1 and user_id = a;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  update public.anniversaries set title = 'x' where id = d;
  get diagnostics n = row_count;
  if n = 0 then passes := passes + 1; res := res || 'T8 나간 뒤 못 고침 ok | '; else fails := fails + 1; res := res || 'T8 FAIL | '; end if;
  raise exception 'RLS_TEST_RESULT: 통과 % 실패 % — %', passes, fails, res;
end $$;
