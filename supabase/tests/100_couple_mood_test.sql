-- 100 마음 날씨 시험 (2026-12-25) — 100 본문 뒤에 붙여 한 요청으로 보낸다. 끝에서 예외로 전부 되돌린다.
do $$
declare
  a uuid; b uuid; c uuid; ids uuid[]; s1 uuid; n int; v text; res text := ''; fails int := 0; passes int := 0;
begin
  select array_agg(id) into ids from (
    select u.id from public.users u
    where not u.is_admin and not exists (select 1 from public.space_members m join public.spaces s on s.id = m.space_id
                                         where m.user_id = u.id and s.type = 'couple')
    order by u.created_at limit 3) x;
  a := ids[1]; b := ids[2]; c := ids[3];
  insert into public.spaces (name, type, invite_code, created_by) values ('시험1', 'couple', upper(substr(md5(random()::text), 1, 6)), a) returning id into s1;
  insert into public.space_members (space_id, user_id, role, color) values (s1, a, 'owner', '#EE8577'), (s1, b, 'member', '#93C1E0');

  -- a 가 마음을 고름 → 저장 + 상대에게만 알림
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.set_couple_mood(s1, 'miss');
  perform set_config('role', 'none', true);
  select count(*) into n from public.notifications_queue where space_id = s1 and type = 'couple_mood' and recipient_user_id = b and payload->>'mood' = 'miss';
  if n = 1 and not exists (select 1 from public.notifications_queue where space_id = s1 and recipient_user_id = a)
    then passes := passes + 1; res := res || 'T1 상대에게만 알림 ok | '; else fails := fails + 1; res := res || 'T1 FAIL | '; end if;

  -- 10분 안에 바꾸면 값만 바뀜(시험은 한 거래라 now() 가 같다 → 알린 시각을 5분 전으로 옮겨 본다)
  update public.couple_moods set notified_at = now() - interval '5 minutes' where space_id = s1;
  perform set_config('role', 'authenticated', true);
  perform public.set_couple_mood(s1, 'rain');
  -- 지웠다가 다시 골라도 간격은 이어진다
  perform public.set_couple_mood(s1, null);
  perform public.set_couple_mood(s1, 'rain');
  perform set_config('role', 'none', true);
  select count(*) into n from public.notifications_queue where space_id = s1 and type = 'couple_mood';
  select mood into v from public.couple_moods where space_id = s1 and user_id = a;
  if n = 1 and v = 'rain' then passes := passes + 1; res := res || 'T2 10분 안에는 값만 ok | '; else fails := fails + 1; res := res || 'T2 FAIL ' || n || ' | '; end if;

  -- 10분이 지나면 다시 알림
  update public.couple_moods set notified_at = now() - interval '11 minutes' where space_id = s1;
  perform set_config('role', 'authenticated', true);
  perform public.set_couple_mood(s1, 'rain');
  perform set_config('role', 'none', true);
  select count(*) into n from public.notifications_queue where space_id = s1 and type = 'couple_mood';
  if n = 2 then passes := passes + 1; res := res || 'T3 10분 뒤 다시 알림 ok | '; else fails := fails + 1; res := res || 'T3 FAIL ' || n || ' | '; end if;

  -- 지우기는 알리지 않음
  update public.couple_moods set notified_at = null where space_id = s1;
  perform set_config('role', 'authenticated', true);
  perform public.set_couple_mood(s1, null);
  perform set_config('role', 'none', true);
  select count(*) into n from public.notifications_queue where space_id = s1 and type = 'couple_mood';
  if n = 2 then passes := passes + 1; res := res || 'T4 지우기는 조용히 ok | '; else fails := fails + 1; res := res || 'T4 FAIL ' || n || ' | '; end if;

  -- 모르는 마음 · 표에 바로 쓰기 거절
  perform set_config('role', 'authenticated', true);
  begin perform public.set_couple_mood(s1, 'happy'); fails := fails + 1; res := res || 'T5 FAIL | ';
  exception when check_violation then passes := passes + 1; res := res || 'T5 모르는 마음 거절 ok | '; end;
  begin insert into public.couple_moods (space_id, user_id, mood) values (s1, b, 'sun'); fails := fails + 1; res := res || 'T6 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T6 바로 쓰기 거절 ok | '; end;

  -- 상대는 봄 · 남은 못 보고 못 씀
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.couple_moods where space_id = s1;
  if n = 1 then passes := passes + 1; res := res || 'T7 상대는 봄 ok | '; else fails := fails + 1; res := res || 'T7 FAIL | '; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  select count(*) into n from public.couple_moods where space_id = s1;
  if n = 0 then passes := passes + 1; res := res || 'T8 남은 못 봄 ok | '; else fails := fails + 1; res := res || 'T8 FAIL | '; end if;
  begin perform public.set_couple_mood(s1, 'sun'); fails := fails + 1; res := res || 'T9 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T9 남은 못 씀 ok | '; end;

  -- 끊긴 뒤에는 쓰지도 보지도 못함
  perform set_config('role', 'none', true);
  update public.spaces set couple_ended_at = now(), couple_ended_by = b where id = s1;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin perform public.set_couple_mood(s1, 'sun'); fails := fails + 1; res := res || 'T10 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T10 끊긴 뒤 거절 ok | '; end;
  select count(*) into n from public.couple_moods where space_id = s1;
  if n = 0 then passes := passes + 1; res := res || 'T11 끊긴 뒤 안 보임 ok | '; else fails := fails + 1; res := res || 'T11 FAIL | '; end if;

  raise exception 'RLS_TEST_RESULT: PASS % / FAIL % — %', passes, fails, res;
end $$;
