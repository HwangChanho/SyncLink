-- 102 둘 중 하나 시험 (2026-12-25) — 102 본문 뒤에 붙여 한 요청으로 보낸다. 끝에서 예외로 전부 되돌린다.
do $$
declare
  a uuid; b uuid; c uuid; ids uuid[]; s1 uuid; solo uuid; r record; res text := ''; fails int := 0; passes int := 0;
begin
  select array_agg(id) into ids from (
    select u.id from public.users u
    where not u.is_admin and not exists (select 1 from public.space_members m join public.spaces s on s.id = m.space_id
                                         where m.user_id = u.id and s.type = 'couple')
    order by u.created_at limit 3) x;
  if coalesce(array_length(ids, 1), 0) < 3 then raise exception 'RLS_TEST_RESULT: 준비 실패 — 사용자 3명 부족'; end if;
  a := ids[1]; b := ids[2]; c := ids[3];
  insert into public.spaces (name, type, invite_code, created_by) values ('시험1', 'couple', upper(substr(md5(random()::text), 1, 6)), a) returning id into s1;
  insert into public.space_members (space_id, user_id, role, color) values (s1, a, 'owner', '#EE8577'), (s1, b, 'member', '#93C1E0');
  insert into public.spaces (name, type, invite_code, created_by) values ('혼자', 'couple', upper(substr(md5(random()::text), 1, 6)), c) returning id into solo;
  insert into public.space_members (space_id, user_id, role, color) values (solo, c, 'owner', '#EE8577');
  perform set_config('role', 'authenticated', true);

  -- 처음 = 1번 문제, 아무도 안 고름
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select * into r from public.couple_balance_state(s1);
  if r.round = 1 and r.my_pick is null and not r.partner_picked and r.last_round is null
    then passes := passes + 1; res := res || 'T1 처음 ok | '; else fails := fails + 1; res := res || 'T1 FAIL ' || r::text || ' | '; end if;

  -- 고르고 바꾸기
  perform public.pick_couple_balance(s1, 1::smallint, 0::smallint);
  perform public.pick_couple_balance(s1, 1::smallint, 1::smallint);
  select * into r from public.couple_balance_state(s1);
  if r.round = 1 and r.my_pick = 1 and not r.partner_picked
    then passes := passes + 1; res := res || 'T2 상대 전에는 바꿈 ok | '; else fails := fails + 1; res := res || 'T2 FAIL ' || r::text || ' | '; end if;

  -- 상대는 «골랐다»만 알고 무엇인지는 모른다
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select * into r from public.couple_balance_state(s1);
  if r.partner_picked and r.my_pick is null and r.last_partner_pick is null
    then passes := passes + 1; res := res || 'T3 상대 선택 가림 ok | '; else fails := fails + 1; res := res || 'T3 FAIL ' || r::text || ' | '; end if;

  -- 둘 다 고르면 열리고 다음 번호로
  perform public.pick_couple_balance(s1, 1::smallint, 0::smallint);
  select * into r from public.couple_balance_state(s1);
  if r.round = 2 and r.my_pick is null and not r.partner_picked and r.last_round = 1 and r.last_my_pick = 0 and r.last_partner_pick = 1 and r.last_done_at is not null
    then passes := passes + 1; res := res || 'T4 열림 ok | '; else fails := fails + 1; res := res || 'T4 FAIL ' || r::text || ' | '; end if;

  -- 열린 뒤 바꾸기 · 건너뛰기 거절
  begin perform public.pick_couple_balance(s1, 1::smallint, 1::smallint); fails := fails + 1; res := res || 'T5 FAIL | ';
  exception when raise_exception then passes := passes + 1; res := res || 'T5 열린 뒤 못 바꿈 ok | '; end;
  begin perform public.pick_couple_balance(s1, 5::smallint, 1::smallint); fails := fails + 1; res := res || 'T6 FAIL | ';
  exception when raise_exception then passes := passes + 1; res := res || 'T6 건너뛰기 거절 ok | '; end;

  -- 모르는 값 · 표 바로 읽기 거절
  begin perform public.pick_couple_balance(s1, 2::smallint, 2::smallint); fails := fails + 1; res := res || 'T7 FAIL | ';
  exception when check_violation then passes := passes + 1; res := res || 'T7 모르는 값 거절 ok | '; end;
  begin perform 1 from public.couple_balance_picks; fails := fails + 1; res := res || 'T8 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T8 표 읽기 거절 ok | '; end;

  -- 남 · 혼자
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin perform public.couple_balance_state(s1); fails := fails + 1; res := res || 'T9 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T9 남은 못 봄 ok | '; end;
  begin perform public.pick_couple_balance(solo, 1::smallint, 0::smallint); fails := fails + 1; res := res || 'T10 FAIL | ';
  exception when raise_exception then passes := passes + 1; res := res || 'T10 혼자는 못 고름 ok | '; end;

  -- 끊긴 연결 · 로그인 안 함
  perform set_config('role', 'none', true);
  update public.spaces set couple_ended_at = now() where id = s1;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin perform public.pick_couple_balance(s1, 2::smallint, 0::smallint); fails := fails + 1; res := res || 'T11 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T11 끊긴 뒤 거절 ok | '; end;
  perform set_config('role', 'anon', true);
  begin perform public.couple_balance_state(s1); fails := fails + 1; res := res || 'T12 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T12 로그인 안 하면 거절 ok | '; end;

  raise exception 'RLS_TEST_RESULT: PASS % FAIL % — %', passes, fails, res;
end $$;
