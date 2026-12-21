-- 093 실시간 그리기 시험 (2026-12-21) — 093 본문 뒤에 붙여 한 요청으로 보낸다. 끝에서 예외로 전부 되돌린다.
do $$
declare
  a uuid; b uuid; c uuid; ids uuid[]; s1 uuid; r record; over boolean; n int;
  tok1 text := repeat('a1', 40); tok2 text := repeat('b2', 40); tok3 text := repeat('c3', 40);
  res text := ''; fails int := 0; passes int := 0;
begin
  select array_agg(id) into ids from (
    select u.id from public.users u
    where not u.is_admin and u.push_enabled is not false
      and not exists (select 1 from public.space_members m join public.spaces s on s.id = m.space_id where m.user_id = u.id and s.type = 'couple')
    order by u.created_at limit 3) x;
  a := ids[1]; b := ids[2]; c := ids[3];
  insert into public.spaces (name, type, invite_code, created_by) values ('시험1', 'couple', upper(substr(md5(random()::text), 1, 6)), a) returning id into s1;
  insert into public.space_members (space_id, user_id, role, color) values (s1, a, 'owner', '#EE8577'), (s1, b, 'member', '#93C1E0');

  select * into r from public.live_drawing_target(a, s1, false);
  if r.action = 'none' then passes := passes + 1; res := res || 'T1 받을 기기 없음 ok | '; else fails := fails + 1; res := res || 'T1 FAIL ' || r.action || ' | '; end if;

  -- b 의 iPhone 이 토큰을 맡김
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  over := public.register_live_token('start', tok1);
  begin perform 1 from public.live_drawing_devices; fails := fails + 1; res := res || 'T2 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T2 표 직접 읽기 거절 ok | '; end;
  begin perform public.live_drawing_target(a, s1, false); fails := fails + 1; res := res || 'T3 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T3 앱에서 대상 조회 거절 ok | '; end;
  perform set_config('role', 'none', true);

  select * into r from public.live_drawing_target(a, s1, false);
  if r.action = 'start' and r.token = tok1 and r.receiver = b then passes := passes + 1; res := res || 'T4 첫 획은 띄우기 ok | '; else fails := fails + 1; res := res || 'T4 FAIL | '; end if;
  select * into r from public.live_drawing_target(a, s1, false);
  if r.action = 'wait' and r.token is null then passes := passes + 1; res := res || 'T5 두 번 안 띄움 ok | '; else fails := fails + 1; res := res || 'T5 FAIL ' || r.action || ' | '; end if;

  perform set_config('role', 'authenticated', true);
  over := public.register_live_token('update', tok2);
  perform set_config('role', 'none', true);
  select * into r from public.live_drawing_target(a, s1, false);
  if not over and r.action = 'update' and r.token = tok2 then passes := passes + 1; res := res || 'T6 획 더하기 ok | '; else fails := fails + 1; res := res || 'T6 FAIL | '; end if;
  select * into r from public.live_drawing_target(a, s1, true);
  if r.action = 'update' and r.token = tok2 then passes := passes + 1; res := res || 'T7 끝내기 ok | '; else fails := fails + 1; res := res || 'T7 FAIL | '; end if;
  select * into r from public.live_drawing_target(a, s1, false);
  if r.action = 'start' then passes := passes + 1; res := res || 'T8 끝난 뒤 새 그림은 다시 띄움 ok | '; else fails := fails + 1; res := res || 'T8 FAIL ' || r.action || ' | '; end if;

  -- 토큰보다 끝이 먼저 온 경우 → 토큰을 맡길 때 «이미 끝남»
  update public.live_drawing_devices set started_at = now() - interval '5 seconds' where user_id = b;
  select * into r from public.live_drawing_target(a, s1, true);
  perform set_config('role', 'authenticated', true);
  over := public.register_live_token('update', tok3);
  perform set_config('role', 'none', true);
  if r.action = 'none' and over then passes := passes + 1; res := res || 'T9 늦은 토큰은 바로 내림 ok | '; else fails := fails + 1; res := res || 'T9 FAIL | '; end if;

  -- 남·끊긴 커플·알림 끔
  select * into r from public.live_drawing_target(c, s1, false);
  if r.action = 'none' then passes := passes + 1; res := res || 'T10 남은 못 보냄 ok | '; else fails := fails + 1; res := res || 'T10 FAIL | '; end if;
  update public.users set push_enabled = false where id = b;
  select * into r from public.live_drawing_target(a, s1, false);
  if r.action = 'none' then passes := passes + 1; res := res || 'T11 알림 끔 ok | '; else fails := fails + 1; res := res || 'T11 FAIL | '; end if;
  update public.users set push_enabled = true where id = b;
  update public.spaces set couple_ended_at = now() where id = s1;
  select * into r from public.live_drawing_target(a, s1, false);
  if r.action = 'none' then passes := passes + 1; res := res || 'T12 끊긴 커플 ok | '; else fails := fails + 1; res := res || 'T12 FAIL | '; end if;

  -- 같은 기기로 다른 사람이 로그인 → 앞사람 줄은 사라짐 · 로그아웃 → 지움
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  perform public.register_live_token('start', tok1);
  perform set_config('role', 'none', true);
  select count(*) into n from public.live_drawing_devices where user_id in (b, c);
  if n = 1 then passes := passes + 1; res := res || 'T13 기기 주인 바뀜 ok | '; else fails := fails + 1; res := res || 'T13 FAIL ' || n || ' | '; end if;
  perform set_config('role', 'authenticated', true);
  perform public.forget_live_device();
  perform set_config('role', 'none', true);
  select count(*) into n from public.live_drawing_devices where user_id in (b, c);
  if n = 0 then passes := passes + 1; res := res || 'T14 로그아웃 ok'; else fails := fails + 1; res := res || 'T14 FAIL'; end if;

  raise exception 'PASS=% FAIL=% :: %', passes, fails, res;
end $$;
