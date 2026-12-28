-- 106 매운맛 시험 (2026-12-28) — 106 본문 뒤에 붙여 한 요청으로 보낸다. 끝에서 예외로 전부 되돌린다.
do $$
declare
  a uuid; b uuid; c uuid; ids uuid[]; s1 uuid; r record; n int; res text := ''; fails int := 0; passes int := 0;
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
  -- 1번은 어제 둘 다 고름
  insert into public.couple_balance_picks (space_id, round, user_id, pick, picked_at) values (s1, 1, a, 0, now() - interval '1 day'), (s1, 1, b, 0, now() - interval '1 day');
  perform set_config('role', 'authenticated', true);

  -- a 만 켬 → 매운맛은 안 나오고, 매운맛 번호로 고르기도 거절
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.set_couple_spicy(s1, true);
  select * into r from public.couple_balance_now(s1);
  if r.round = 2 and r.spicy_mine and not r.spicy_on and r.last_round = 1
    then passes := passes + 1; res := res || 'T1 혼자 켜면 안 나옴 ok | '; else fails := fails + 1; res := res || 'T1 FAIL ' || r::text || ' | '; end if;
  begin perform public.pick_couple_balance(s1, 1001::smallint, 0::smallint); fails := fails + 1; res := res || 'T2 FAIL | ';
  exception when raise_exception then passes := passes + 1; res := res || 'T2 혼자 켜고 고르기 거절 ok | '; end;

  -- b 도 켬 → 매운맛 1번, 옛 상태는 그대로 2번
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select * into r from public.couple_balance_now(s1);
  if not r.spicy_mine and not r.spicy_on then passes := passes + 1; res := res || 'T3 상대가 켠 것은 안 보임 ok | '; else fails := fails + 1; res := res || 'T3 FAIL ' || r::text || ' | '; end if;
  perform public.set_couple_spicy(s1, true);
  perform public.set_couple_spicy(s1, true);
  select * into r from public.couple_balance_now(s1);
  if r.round = 1001 and r.spicy_mine and r.spicy_on and (select s.round from public.couple_balance_state(s1) s) = 2
    then passes := passes + 1; res := res || 'T4 둘 다 켜면 나옴·옛 앱은 모름 ok | '; else fails := fails + 1; res := res || 'T4 FAIL ' || r::text || ' | '; end if;

  -- 둘 다 고르면 열리고 다음은 원래 문제
  perform public.pick_couple_balance(s1, 1001::smallint, 1::smallint);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select * into r from public.couple_balance_now(s1);
  if r.partner_picked and r.my_pick is null and r.last_round = 1 then passes := passes + 1; res := res || 'T5 상대 선택 가림 ok | '; else fails := fails + 1; res := res || 'T5 FAIL ' || r::text || ' | '; end if;
  perform public.pick_couple_balance(s1, 1001::smallint, 0::smallint);
  select * into r from public.couple_balance_now(s1);
  if r.round = 2 and r.last_round = 1001 and r.last_my_pick = 0 and r.last_partner_pick = 1 and (select s.last_round from public.couple_balance_state(s1) s) = 1
    then passes := passes + 1; res := res || 'T6 열림·번갈아 ok | '; else fails := fails + 1; res := res || 'T6 FAIL ' || r::text || ' | '; end if;
  -- 원래 문제를 끝내면 다시 매운맛 2번(같은 거래라 now() 가 같으므로 앞의 것을 과거로 민다)
  perform set_config('role', 'none', true);
  update public.couple_balance_picks set picked_at = now() - interval '1 hour' where space_id = s1 and round = 1001;
  perform set_config('role', 'authenticated', true);
  perform public.pick_couple_balance(s1, 2::smallint, 0::smallint);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.pick_couple_balance(s1, 2::smallint, 0::smallint);
  select * into r from public.couple_balance_now(s1);
  if r.round = 1002 and r.last_round = 2 then passes := passes + 1; res := res || 'T7 다시 매운맛 ok | '; else fails := fails + 1; res := res || 'T7 FAIL ' || r::text || ' | '; end if;

  -- 매운맛 30개를 다 풀면 원래 문제만
  perform set_config('role', 'none', true);
  insert into public.couple_balance_picks (space_id, round, user_id, pick, picked_at)
    select s1, g, u, 0, now() - interval '2 hours' from generate_series(1002, 1030) g, unnest(array[a, b]) u;
  perform set_config('role', 'authenticated', true);
  select * into r from public.couple_balance_now(s1);
  if r.round = 3 then passes := passes + 1; res := res || 'T8 다 풀면 원래만 ok | '; else fails := fails + 1; res := res || 'T8 FAIL ' || r::text || ' | '; end if;

  -- 누가 고른 원래 문제가 있으면 그것부터 · 원래 문제를 다 풀었으면 매운맛만
  perform set_config('role', 'none', true);
  delete from public.couple_balance_picks where space_id = s1 and round > 1001;
  insert into public.couple_balance_picks (space_id, round, user_id, pick) values (s1, 3, a, 0);
  perform set_config('role', 'authenticated', true);
  select * into r from public.couple_balance_now(s1);
  if r.round = 3 and r.partner_picked then passes := passes + 1; res := res || 'T8a 고른 원래 문제부터 ok | '; else fails := fails + 1; res := res || 'T8a FAIL ' || r::text || ' | '; end if;
  perform set_config('role', 'none', true);
  insert into public.couple_balance_picks (space_id, round, user_id, pick, picked_at) select s1, 60, u, 0, now() - interval '3 hours' from unnest(array[a, b]) u;
  update public.couple_balance_picks set picked_at = now() + interval '1 second' where space_id = s1 and round = 1001;
  perform set_config('role', 'authenticated', true);
  select * into r from public.couple_balance_now(s1);
  if r.round = 1002 and r.last_round = 1001 then passes := passes + 1; res := res || 'T8b 원래를 다 풀면 매운맛만 ok | '; else fails := fails + 1; res := res || 'T8b FAIL ' || r::text || ' | '; end if;
  perform set_config('role', 'none', true);
  delete from public.couple_balance_picks where space_id = s1 and round in (3, 60);
  perform set_config('role', 'authenticated', true);

  -- 한 사람이 끄면 바로 사라지고 답도 지워진다. 원래 답은 남는다
  perform public.set_couple_spicy(s1, false);
  select * into r from public.couple_balance_now(s1);
  perform set_config('role', 'none', true);
  select count(*) into n from public.couple_balance_picks where space_id = s1;
  if r.round = 3 and r.last_round = 2 and not r.spicy_mine and not r.spicy_on and n = 4
    then passes := passes + 1; res := res || 'T9 끄면 지움 ok | '; else fails := fails + 1; res := res || 'T9 FAIL ' || r::text || n || ' | '; end if;

  -- 남 · 표 바로 읽기 · 로그인 안 함
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin perform public.set_couple_spicy(s1, true); fails := fails + 1; res := res || 'T10 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T10 남은 못 켬 ok | '; end;
  begin perform 1 from public.couple_balance_spicy; fails := fails + 1; res := res || 'T11 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T11 표 읽기 거절 ok | '; end;
  perform set_config('role', 'anon', true);
  begin perform public.couple_balance_now(s1); fails := fails + 1; res := res || 'T12 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T12 로그인 안 하면 거절 ok | '; end;

  -- 끊으면 켬도 답도 지워진다
  perform set_config('role', 'none', true);
  insert into public.couple_balance_spicy (space_id, user_id) values (s1, b);
  insert into public.couple_balance_picks (space_id, round, user_id, pick) values (s1, 1001, a, 0);
  update public.spaces set couple_ended_at = now() where id = s1;
  if not exists (select 1 from public.couple_balance_spicy where space_id = s1)
     and not exists (select 1 from public.couple_balance_picks where space_id = s1 and round > 1000)
    then passes := passes + 1; res := res || 'T13 끊으면 지움 ok | '; else fails := fails + 1; res := res || 'T13 FAIL | '; end if;

  raise exception 'RLS_TEST_RESULT: 통과 % 실패 % — %', passes, fails, res;
end $$;
