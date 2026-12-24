-- ============================================================================
-- 097 여러 상대와 연결 시험 (2026-12-24)
-- 쓰는 법: 097_couple_many.sql 본문 뒤에 붙여 한 요청으로 보낸다(이미 적용했으면 이 파일만).
--   맨 끝에서 일부러 예외를 내 전부 되돌린다 — 결과는 메시지의 «PASS n / FAIL n».
-- 등장인물(커플 공간에 들어간 적 없는 사용자 4명): a·b 는 이미 연결(s1, a 는 Pro) · c(새로 부르는 사람) · d(남)
-- ============================================================================
do $$
declare
  ids uuid[]; a uuid; b uuid; c uuid; d uuid;
  s1 uuid; s2 uuid; v uuid; k text; k2 text; ka text; st text; n int; n2 int; ok boolean; arr uuid[];
  res text := ''; fails int := 0; passes int := 0;
begin
  select array_agg(id) into ids from (
    select u.id from public.users u
    where not u.is_admin and u.subscription_plan = 'free'
      and not exists (select 1 from public.space_members m join public.spaces s on s.id = m.space_id
                      where m.user_id = u.id and s.type = 'couple')
    order by u.created_at limit 3) x;
  -- 구독 칸은 보호돼 있다 → 바꾸지 않고 이미 Pro 인 사람을 쓴다
  select u.id into a from public.users u
  where not u.is_admin and u.subscription_plan = 'pro'
    and not exists (select 1 from public.space_members m join public.spaces s on s.id = m.space_id
                    where m.user_id = u.id and s.type = 'couple')
  order by u.created_at limit 1;
  if a is null or coalesce(array_length(ids, 1), 0) < 3 then raise exception 'RLS_TEST_RESULT: 준비 실패 — 사용자 부족'; end if;
  b := ids[1]; c := ids[2]; d := ids[3];
  insert into public.spaces (name, type, invite_code, created_by) values ('시험1', 'couple', public._new_invite_code(), a) returning id into s1;
  insert into public.space_members (space_id, user_id, role, color, joined_at) values
    (s1, a, 'owner', '#EE8577', now() - interval '2 days'), (s1, b, 'member', '#93C1E0', now() - interval '2 days');
  k := public._new_invite_code();
  insert into public.spaces (name, type, invite_code, created_by) values ('시험2', 'couple', k, c) returning id into s2;
  insert into public.space_members (space_id, user_id, role, color) values (s2, c, 'owner', '#EE8577');
  perform set_config('role', 'authenticated', true);

  -- ── 옛 앱: 이미 연결된 사람은 지금처럼 막힌다 ─────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select status into st from public.preview_couple_invite(k);
  begin v := public.accept_couple_invite(k, '#93C1E0'); ok := false;
  exception when others then ok := sqlerrm = 'already_coupled'; end;
  if st = 'already_coupled' and ok then passes := passes + 1; res := res || 'T1 옛 앱은 그대로 막힘 ok | '; else fails := fails + 1; res := res || 'T1 FAIL(' || st || ') | '; end if;

  -- ── 새 앱: 다른 사람의 초대는 된다. 내가 먼저 부르던 자리는 남는다 ─────────
  ka := public.couple_invite_another('시험', '#EE8577');
  if ka = public.couple_invite_another('시험', '#EE8577') then passes := passes + 1; res := res || 'T2 두 번 불러도 한 자리 ok | '; else fails := fails + 1; res := res || 'T2 FAIL | '; end if;
  select status into st from public.preview_couple_invite(k, true);
  v := public.accept_couple_invite(k, '#93C1E0', true);
  if st = 'ok' and v = s2 then passes := passes + 1; res := res || 'T3 새 앱은 수락됨 ok | '; else fails := fails + 1; res := res || 'T3 FAIL(' || st || ') | '; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  if public.answer_couple_join(a, true) then passes := passes + 1; res := res || 'T4 두 번째 연결 ok | '; else fails := fails + 1; res := res || 'T4 FAIL | '; end if;
  perform set_config('role', 'none', true);
  if public._couple_count(a) = 2 and exists (select 1 from public.spaces where invite_code = ka) and exists (select 1 from public.spaces where id = s1 and couple_ended_at is null)
  then passes := passes + 1; res := res || 'T5 첫 연결·부르던 자리 그대로 ok | '; else fails := fails + 1; res := res || 'T5 FAIL | '; end if;
  select count(*) into n from public.notifications_queue where recipient_user_id = b and created_at >= now();
  if n = 0 then passes := passes + 1; res := res || 'T6 기존 상대에게 알림 없음 ok | '; else fails := fails + 1; res := res || 'T6 FAIL(' || n || ') | '; end if;
  perform set_config('role', 'authenticated', true);

  -- ── 다른 연결이 새지 않는다 ────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*), count(*) filter (where space_id <> s1) into n, n2 from public.space_members;
  if n = 2 and n2 = 0 then passes := passes + 1; res := res || 'T7 상대는 다른 연결을 못 봄 ok | '; else fails := fails + 1; res := res || 'T7 FAIL(' || n || '/' || n2 || ') | '; end if;
  select count(*) into n from public.spaces where id = s2;
  if n = 0 then passes := passes + 1; res := res || 'T8 다른 공간 못 봄 ok | '; else fails := fails + 1; res := res || 'T8 FAIL | '; end if;

  -- ── 이미 연결된 그 사람끼리는 또 연결되지 않는다 ───────────────────────────
  select status into st from public.preview_couple_invite(ka, true);
  begin v := public.accept_couple_invite(ka, '#93C1E0', true); ok := false;
  exception when others then ok := sqlerrm = 'already_coupled'; end;
  if st = 'already_coupled' and ok then passes := passes + 1; res := res || 'T9 같은 상대 중복 막힘 ok | '; else fails := fails + 1; res := res || 'T9 FAIL(' || st || ') | '; end if;

  -- ── 옛 앱으로 수락하고 기다리는 사이 연결이 생기면 확인에서 막힌다 ─────────
  perform set_config('request.jwt.claims', json_build_object('sub', d, 'role', 'authenticated')::text, true);
  v := public.accept_couple_invite(ka, '#93C1E0');
  perform set_config('role', 'none', true);
  insert into public.spaces (name, type, invite_code, created_by) values ('시험3', 'couple', public._new_invite_code(), d) returning id into v;
  insert into public.space_members (space_id, user_id, role, color) values (v, d, 'owner', '#EE8577'), (v, c, 'member', '#93C1E0');
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  if not public.answer_couple_join(d, true) then passes := passes + 1; res := res || 'T10 옛 앱 수락자 이중 연결 막힘 ok | '; else fails := fails + 1; res := res || 'T10 FAIL | '; end if;

  -- ── 위치: 상대마다 따로 ────────────────────────────────────────────────────
  perform public.couple_location_start(s1, 't2', false, true);
  perform public.couple_location_start(s2, 't2', false, true);
  arr := public.couple_location_put_many(array[s1], 37.5, 127, 20, now() - interval '10 minutes');
  select count(*) filter (where space_id = s1 and lat = 37.5), count(*) filter (where space_id = s2 and lat is null) into n, n2 from public.couple_locations where user_id = a;
  if arr = array[s1] and n = 1 and n2 = 1 then passes := passes + 1; res := res || 'T11 고른 상대에게만 보냄 ok | '; else fails := fails + 1; res := res || 'T11 FAIL | '; end if;
  arr := public.couple_location_put_many(array[s1, s2], 37.6, 127, 20, now() - interval '5 minutes');
  select count(*) filter (where receiver_id = b), count(*) filter (where receiver_id = c) into n, n2 from public.couple_location_logs;
  if cardinality(arr) = 2 and n = 2 and n2 = 1 then passes := passes + 1; res := res || 'T12 기록이 상대마다 ok | '; else fails := fails + 1; res := res || 'T12 FAIL(' || n || '/' || n2 || ') | '; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  select count(*), count(*) filter (where space_id = s2) into n, n2 from public.couple_locations;
  if n = 1 and n2 = 1 then passes := passes + 1; res := res || 'T13 상대는 자기에게 준 것만 봄 ok | '; else fails := fails + 1; res := res || 'T13 FAIL(' || n || ') | '; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.couple_location_stop(s1);
  arr := public.couple_location_put_many(array[s1, s2], 37.7, 127, 20, now());
  select count(*) filter (where receiver_id = b), count(*) filter (where receiver_id = c) into n, n2 from public.couple_location_logs;
  if arr = array[s2] and n = 0 and n2 = 2 then passes := passes + 1; res := res || 'T14 한 사람에게만 끔 ok | '; else fails := fails + 1; res := res || 'T14 FAIL(' || n || '/' || n2 || ') | '; end if;
  -- 옛 앱에서 켜면 그 한 사람만 남는다
  perform public.couple_location_start(s1, 't1', true);
  select count(*), count(*) filter (where space_id = s1) into n, n2 from public.couple_locations where user_id = a;
  select count(*) into st from public.couple_location_consents where revoked_at is null;
  if n = 1 and n2 = 1 and st = '1' then passes := passes + 1; res := res || 'T15 옛 앱은 한 사람만 ok | '; else fails := fails + 1; res := res || 'T15 FAIL(' || n || '/' || st || ') | '; end if;
  -- 모아서 알림: 상대마다 하나씩
  perform public.couple_location_start(s2, 't2', true, true);
  perform set_config('role', 'none', true);
  update public.couple_location_consents set agreed_at = now() - interval '31 days' where user_id = a and revoked_at is null;
  insert into public.couple_location_logs (user_id, receiver_id) values (a, b), (a, c), (a, c);
  perform public.couple_location_daily();
  select count(*), count(distinct space_id) into n, n2 from public.notifications_queue where recipient_user_id = a and type = 'couple_location_digest';
  if n = 2 and n2 = 2 then passes := passes + 1; res := res || 'T16 모아서 알림 상대마다 ok | '; else fails := fails + 1; res := res || 'T16 FAIL(' || n || '/' || n2 || ') | '; end if;

  -- 옛 앱 기기: 둘 이상에게 켰으면 보내지 않고 «꺼짐»으로 답한다(그 기기는 멈춘다)
  perform set_config('role', 'authenticated', true);
  ok := public.couple_location_put(38, 128, 20, now() + interval '1 minute');
  select count(*) into n from public.couple_locations where user_id = a and lat = 38;
  perform set_config('role', 'none', true);
  if not ok and n = 0 then passes := passes + 1; res := res || 'T24 옛 앱 기기는 여럿에게 안 보냄 ok | '; else fails := fails + 1; res := res || 'T24 FAIL(' || n || ') | '; end if;

  -- ── 실시간 그리기: 먼저 그리는 상대의 것만 뜨고, 끝나면 다음 상대가 뜬다 ───
  update public.users set push_enabled = true where id = a;
  insert into public.live_drawing_devices (user_id, start_token) values (a, repeat('a', 64))
  on conflict (user_id) do update set start_token = excluded.start_token, update_token = null, started_at = null, finished_at = null, showing_space = null;
  select t.action into st from public.live_drawing_target(b, s1, false) t;
  update public.live_drawing_devices set update_token = repeat('b', 64) where user_id = a;
  select st || '/' || t.action into st from public.live_drawing_target(c, s2, false) t;
  select st || '/' || t.action into st from public.live_drawing_target(c, s2, true) t;
  select st || '/' || t.action into st from public.live_drawing_target(b, s1, false) t;
  select st || '/' || t.action into st from public.live_drawing_target(b, s1, true) t;
  -- 한 트랜잭션에서는 now() 가 같아 «끝낸 때 > 띄운 때»가 안 된다 → 띄운 때를 당긴다
  update public.live_drawing_devices set started_at = started_at - interval '1 second' where user_id = a;
  select st || '/' || t.action into st from public.live_drawing_target(c, s2, false) t;
  if st = 'start/none/none/update/update/start' then passes := passes + 1; res := res || 'T25 그리기 안 섞임 ok | '; else fails := fails + 1; res := res || 'T25 FAIL(' || st || ') | '; end if;

  -- ── Pro: 고른 한 사람에게만(기본 = 먼저 연결된 b) ───────────────────────────
  if public._couple_plan(b) = 'pro' and public._couple_plan(c) = 'free' and public._couple_plan(a) = 'pro'
  then passes := passes + 1; res := res || 'T17 기본은 먼저 연결된 상대 ok | '; else fails := fails + 1; res := res || 'T17 FAIL | '; end if;
  perform set_config('role', 'authenticated', true);
  perform public.set_couple_pro_space(s2);
  if public.couple_pro_space() = s2 then passes := passes + 1; res := res || 'T18 고르기 ok | '; else fails := fails + 1; res := res || 'T18 FAIL | '; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  ok := public.couple_partner_is_pro();
  begin perform public.set_couple_pro_space(s2); n := 0; exception when insufficient_privilege then n := 1; end;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  if not ok and public.couple_partner_is_pro() and n = 1 then passes := passes + 1; res := res || 'T19 고른 사람만 Pro · 남의 공간 못 고름 ok | '; else fails := fails + 1; res := res || 'T19 FAIL | '; end if;
  perform public.end_couple(s2);
  perform set_config('role', 'none', true);
  if public._couple_plan(b) = 'pro' and public._couple_plan(c) = 'free' then passes := passes + 1; res := res || 'T20 고른 연결이 끊기면 남은 상대로 ok | '; else fails := fails + 1; res := res || 'T20 FAIL | '; end if;
  if exists (select 1 from public.couple_locations where user_id = a and space_id = s1) and not exists (select 1 from public.couple_locations where space_id = s2)
     and (select count(*) from public.couple_location_consents where user_id = a and revoked_at is null) = 1
  then passes := passes + 1; res := res || 'T21 끊은 상대 위치만 지움 ok | '; else fails := fails + 1; res := res || 'T21 FAIL | '; end if;

  -- ── 상한 50 ────────────────────────────────────────────────────────────────
  for n in 1..49 loop
    insert into public.spaces (name, type, invite_code, created_by) values ('채움', 'couple', public._new_invite_code(), a) returning id into v;
    insert into public.space_members (space_id, user_id, role, color) values (v, a, 'owner', '#EE8577'), (v, d, 'member', '#93C1E0');
  end loop;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  k2 := public.couple_invite_another('시험', '#EE8577');
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select status into st from public.preview_couple_invite(k2, true);
  begin v := public.accept_couple_invite(k2, '#93C1E0', true); n := 0; exception when others then n := (sqlerrm = 'couple_limit')::int; end;
  begin k := public.couple_invite_another('시험', '#EE8577'); n2 := 0; exception when others then n2 := (sqlerrm = 'couple_limit')::int; end;
  if st = 'couple_limit' and n = 1 and n2 = 1 then passes := passes + 1; res := res || 'T22 50 상한 ok | '; else fails := fails + 1; res := res || 'T22 FAIL(' || st || '/' || n || '/' || n2 || ') | '; end if;

  -- ── 로그인 안 한 사람 · 도우미 함수 ────────────────────────────────────────
  begin perform public._couple_plan(b); n := 0; exception when insufficient_privilege then n := 1; end;
  perform set_config('role', 'anon', true);
  begin k := public.couple_invite_another('x', 'y'); n2 := 0; exception when insufficient_privilege then n2 := 1; end;
  if n = 1 and n2 = 1 then passes := passes + 1; res := res || 'T23 권한 막힘 ok | '; else fails := fails + 1; res := res || 'T23 FAIL | '; end if;

  -- ── 앱의 createSpace 그대로: 회원 권한으로 공간·내 줄을 넣고 바로 돌려받는다 ──
  -- 돌려받기(returning)는 읽기 정책도 지나야 한다 — 방금 넣은 내 줄이 보여야 커플을 시작할 수 있다.
  perform set_config('role', 'none', true);
  k := public._new_invite_code();
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin
    insert into public.spaces (name, type, invite_code, created_by) values ('시험', 'couple', k, b) returning id into v;
    insert into public.space_members (space_id, user_id, role, color) values (v, b, 'owner', '#EE8577') returning space_id into v;
    ok := v is not null;
  exception when others then ok := false; st := sqlerrm; end;
  if ok then passes := passes + 1; res := res || 'T26 앱에서 공간 만들기 ok | '; else fails := fails + 1; res := res || 'T26 FAIL(' || st || ') | '; end if;

  perform set_config('role', 'none', true);
  raise exception 'RLS_TEST_RESULT: PASS % / FAIL % :: %', passes, fails, res;
end;
$$;
