-- 095 위치 공유 시험 (2026-12-21) — 095 본문 뒤에 붙여 한 요청으로 보낸다. 끝에서 예외로 전부 되돌린다.
do $$
declare
  a uuid; b uuid; c uuid; ids uuid[]; s1 uuid; r record; ok boolean; n int; n2 int; j jsonb;
  t0 timestamptz := now() - interval '1 hour';
  res text := ''; fails int := 0; passes int := 0;
begin
  select array_agg(id) into ids from (
    select u.id from public.users u
    where not u.is_admin
      and not exists (select 1 from public.space_members m join public.spaces s on s.id = m.space_id where m.user_id = u.id and s.type = 'couple')
    order by u.created_at limit 3) x;
  a := ids[1]; b := ids[2]; c := ids[3];
  insert into public.spaces (name, type, invite_code, created_by) values ('시험1', 'couple', upper(substr(md5(random()::text), 1, 6)), a) returning id into s1;
  insert into public.space_members (space_id, user_id, role, color) values (s1, a, 'owner', '#EE8577'), (s1, b, 'member', '#93C1E0');

  -- ── a 로 ─────────────────────────────────────────
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);

  ok := public.couple_location_put(37.5, 127.0, 20, t0);
  if ok is false then passes := passes + 1; res := res || 'T1 켜기 전에는 안 받음 ok | '; else fails := fails + 1; res := res || 'T1 FAIL | '; end if;

  begin insert into public.couple_locations (user_id, space_id, sharing_enabled, lat, lng) values (a, s1, true, 1, 1); fails := fails + 1; res := res || 'T2 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T2 표에 직접 쓰기 거절 ok | '; end;
  begin insert into public.couple_location_consents (user_id, terms_version) values (a, 'x'); fails := fails + 1; res := res || 'T3 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T3 동의 직접 쓰기 거절 ok | '; end;

  perform public.couple_location_start(s1, '2026-12-21', true);
  perform public.couple_location_start(s1, '2026-12-21', true);
  select count(*) filter (where revoked_at is null), count(*) into n, n2 from public.couple_location_consents;
  if n = 1 and n2 = 2 then passes := passes + 1; res := res || 'T4 살아 있는 동의 하나 ok | '; else fails := fails + 1; res := res || 'T4 FAIL ' || n || '/' || n2 || ' | '; end if;

  ok := public.couple_location_put(37.5, 127.0, 20, t0);
  ok := ok and public.couple_location_put(37.6, 127.1, 20, t0 + interval '5 minutes');
  ok := ok and public.couple_location_put(1, 1, 20, t0 + interval '1 minute');            -- 옛것
  ok := ok and public.couple_location_put(2, 2, 20, t0 + interval '5 minutes 3 seconds'); -- 너무 잦음
  select * into r from public.couple_locations where user_id = a;
  select count(*), count(*) filter (where receiver_id = b and source = 'phone' and method = 'app') into n, n2 from public.couple_location_logs;
  if ok and r.lat = 37.6 and n = 2 and n2 = 2 then passes := passes + 1; res := res || 'T5 새 위치만 남고 기록 두 줄 ok | '; else fails := fails + 1; res := res || 'T5 FAIL ' || r.lat || ' ' || n || ' | '; end if;
  ok := public.couple_location_put(37.7, 127.1, 20, now() + interval '1 day');
  select * into r from public.couple_locations where user_id = a;
  if r.located_at <= now() then passes := passes + 1; res := res || 'T6 앞날 시각 안 남김 ok | '; else fails := fails + 1; res := res || 'T6 FAIL | '; end if;
  begin insert into public.couple_location_logs (user_id) values (a); fails := fails + 1; res := res || 'T7 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T7 기록 직접 쓰기 거절 ok | '; end;
  select count(*), sum(times) into n, n2 from public.couple_location_history('Asia/Seoul');
  if n between 1 and 2 and n2 = 3 then passes := passes + 1; res := res || 'T8 내역 ok | '; else fails := fails + 1; res := res || 'T8 FAIL ' || n || '/' || n2 || ' | '; end if;

  -- ── 상대 b · 남 c ────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.couple_locations where user_id = a and lat is not null;
  select count(*) into n2 from public.couple_location_logs;
  if n = 1 and n2 = 0 then passes := passes + 1; res := res || 'T9 상대는 위치만 봄(나는 안 켜도) ok | '; else fails := fails + 1; res := res || 'T9 FAIL ' || n || '/' || n2 || ' | '; end if;
  begin select public.couple_location_history('Asia/Seoul') is not null into ok; if ok is null then passes := passes + 1; res := res || 'T10 남의 내역 안 보임 ok | '; else fails := fails + 1; res := res || 'T10 FAIL | '; end if; end;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  select count(*) into n from public.couple_locations;
  begin perform public.couple_location_start(s1, 'x', true); ok := false; exception when insufficient_privilege then ok := true; end;
  if n = 0 and ok then passes := passes + 1; res := res || 'T11 남은 못 보고 못 켬 ok | '; else fails := fails + 1; res := res || 'T11 FAIL | '; end if;
  begin perform public.couple_location_daily(); fails := fails + 1; res := res || 'T12 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T12 하루 작업은 앱에서 못 부름 ok | '; end;

  -- ── 30일 모아 알리기 · 6개월 지우기 ─────────────────
  perform set_config('role', 'none', true);
  perform public.couple_location_daily();
  select count(*) into n from public.notifications_queue where type = 'couple_location_digest' and space_id = s1;
  update public.couple_location_consents set agreed_at = now() - interval '31 days' where user_id = a and revoked_at is null;
  insert into public.couple_location_logs (user_id, receiver_id, provided_at) values (a, b, now() - interval '7 months');
  perform public.couple_location_daily();
  perform public.couple_location_daily();
  select count(*), max(payload::text)::jsonb into n2, j from public.notifications_queue where type = 'couple_location_digest' and space_id = s1 and recipient_user_id = a;
  if n = 0 and n2 = 1 and (j->>'times')::int = 3 then passes := passes + 1; res := res || 'T13 30일에 한 번 ok | '; else fails := fails + 1; res := res || 'T13 FAIL ' || n || '/' || n2 || ' ' || coalesce(j::text, '') || ' | '; end if;
  select count(*) into n from public.couple_location_logs where user_id = a;
  if n = 3 then passes := passes + 1; res := res || 'T14 6개월 지난 기록 지움 ok | '; else fails := fails + 1; res := res || 'T14 FAIL ' || n || ' | '; end if;

  -- ── 끄기 · 연결 끊기 ───────────────────────────────
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.couple_location_set_digest(false);
  select digest into ok from public.couple_location_consents where revoked_at is null;
  if ok is false then passes := passes + 1; res := res || 'T15 매번 알림으로 바꿈 ok | '; else fails := fails + 1; res := res || 'T15 FAIL | '; end if;
  perform public.couple_location_stop();
  select (select count(*) from public.couple_locations) + (select count(*) from public.couple_location_logs)
       + (select count(*) from public.couple_location_consents where revoked_at is null) into n;
  select count(*) into n2 from public.couple_location_consents;
  if n = 0 and n2 = 2 and not public.couple_location_put(1, 1, 1, now()) then passes := passes + 1; res := res || 'T16 끄면 위치·기록 지움, 동의한 때는 남음 ok | '; else fails := fails + 1; res := res || 'T16 FAIL ' || n || '/' || n2 || ' | '; end if;

  perform public.couple_location_start(s1, '2026-12-21', false);
  ok := public.couple_location_put(1, 1, 1, now());
  perform set_config('role', 'none', true);
  update public.spaces set couple_ended_at = now() where id = s1;
  delete from public.couple_locations where space_id = s1;   -- end_couple(090)이 하는 일
  select count(*) into n from public.couple_location_consents where user_id = a and revoked_at is null;
  if ok and n = 0 then passes := passes + 1; res := res || 'T17 연결 끊으면 동의도 끝 ok | '; else fails := fails + 1; res := res || 'T17 FAIL | '; end if;

  raise exception '통과 % · 실패 % — %', passes, fails, res;
end $$;
