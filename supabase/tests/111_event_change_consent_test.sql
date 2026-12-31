-- 111~113 상대 일정 바꾸기 동의 · 부르기 시험 (2026-12-31)
-- 111·112·113 본문 뒤에 붙여 한 요청으로 보낸다. 끝에서 예외로 전부 되돌린다.
do $$
declare
  a uuid; b uuid; c uuid; ids uuid[]; s1 uuid; ev uuid; ev2 uuid; mine uuid; solo_ev uuid; rid uuid; n int; r record;
  res text := ''; fails int := 0; passes int := 0;
  t0 timestamptz := date_trunc('hour', now()) + interval '3 days';
begin
  select array_agg(id) into ids from (
    select u.id from public.users u
    where not u.is_admin and not exists (select 1 from public.space_members m join public.spaces s on s.id = m.space_id
                                         where m.user_id = u.id and s.type = 'couple')
    order by u.created_at limit 3) x;
  if coalesce(array_length(ids, 1), 0) < 3 then raise exception 'RLS_TEST_RESULT: 준비 실패 — 사용자 3명 부족'; end if;
  a := ids[1]; b := ids[2]; c := ids[3];
  update public.users set push_token = 'ExponentPushToken[test-111]', push_enabled = true where id in (a, b);
  insert into public.spaces (name, type, invite_code, created_by) values ('시험1', 'couple', upper(substr(md5(random()::text), 1, 6)), a) returning id into s1;
  insert into public.space_members (space_id, user_id, role, color) values (s1, a, 'owner', '#EE8577'), (s1, b, 'member', '#93C1E0');
  -- b 가 넣은 일정 둘(함께 보기) + a 의 일정 하나 + b 의 나만 보기 하나
  insert into public.events (user_id, title, location, start_at, end_at) values (b, '영화', '용산', t0, t0 + interval '1 hour') returning id into ev;
  insert into public.events (user_id, title, start_at, end_at) values (b, '저녁', t0, t0 + interval '1 hour') returning id into ev2;
  insert into public.events (user_id, title, start_at, end_at) values (a, '내 것', t0, t0 + interval '1 hour') returning id into mine;
  insert into public.events (user_id, title, start_at, end_at) values (b, '비밀', t0, t0 + interval '1 hour') returning id into solo_ev;
  insert into public.event_shares (event_id, space_id) values (ev, s1), (ev2, s1), (mine, s1);
  delete from public.notifications_queue q where q.space_id = s1;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);

  -- 직접 고치기·지우기는 서버가 막는다(113) · 내 것은 된다
  begin update public.events set title = '바꿈' where id = ev; fails := fails + 1; res := res || 'T1 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T1 직접 고치기 막음 ok | '; end;
  begin delete from public.events where id = ev; fails := fails + 1; res := res || 'T2 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T2 직접 지우기 막음 ok | '; end;
  update public.events set title = '내 것2' where id = mine; get diagnostics n = row_count;
  if n = 1 then passes := passes + 1; res := res || 'T3 내 것은 고침 ok | '; else fails := fails + 1; res := res || 'T3 FAIL | '; end if;

  -- 거절되는 요청들
  begin perform public.send_couple_event_change(s1, mine, 'edit', '{"title":"x"}'); fails := fails + 1; res := res || 'T4 FAIL | ';
  exception when raise_exception then passes := passes + 1; res := res || 'T4 내 일정은 거절 ok | '; end;
  begin perform public.send_couple_event_change(s1, solo_ev, 'edit', '{"title":"x"}'); fails := fails + 1; res := res || 'T5 FAIL | ';
  exception when raise_exception then passes := passes + 1; res := res || 'T5 나만 보기는 거절 ok | '; end;
  begin perform public.send_couple_event_change(s1, ev, 'edit', '{"user_id":"x","google_event_id":"y"}'); fails := fails + 1; res := res || 'T6 FAIL | ';
  exception when raise_exception then passes := passes + 1; res := res || 'T6 못 바꾸는 칸뿐이면 거절 ok | '; end;
  begin perform public.send_couple_event_change(s1, ev, 'edit', jsonb_build_object('start_at', t0, 'end_at', t0 - interval '1 hour', 'all_day', false)); fails := fails + 1; res := res || 'T7 FAIL | ';
  exception when raise_exception then passes := passes + 1; res := res || 'T7 끝<시작 거절 ok | '; end;
  begin perform public.send_couple_event_change(s1, ev, 'drop', '{}'); fails := fails + 1; res := res || 'T8 FAIL | ';
  exception when raise_exception then passes := passes + 1; res := res || 'T8 모르는 종류 거절 ok | '; end;

  -- 답하는 화면에 안 보이는 칸은 받지 않는다
  begin perform public.send_couple_event_change(s1, ev, 'edit', '{"title":"x","repeat_weekdays":[1]}'); fails := fails + 1; res := res || 'T8b FAIL | ';
  exception when raise_exception then passes := passes + 1; res := res || 'T8b 요일만은 거절 ok | '; end;
  begin perform public.send_couple_event_change(s1, ev, 'edit', jsonb_build_object('title', 'x', 'end_at', t0 + interval '9 hours')); fails := fails + 1; res := res || 'T8c FAIL | ';
  exception when raise_exception then passes := passes + 1; res := res || 'T8c 끝만은 거절 ok | '; end;
  begin perform public.send_couple_event_change(s1, ev, 'edit', '{"repeat_until":"2000-01-01T00:00:00Z"}'); fails := fails + 1; res := res || 'T8d FAIL | ';
  exception when raise_exception then passes := passes + 1; res := res || 'T8d 반복 끝은 거절 ok | '; end;

  -- 보낸다(두 번째가 첫 번째를 대신한다)
  perform public.send_couple_event_change(s1, ev, 'edit', '{"title":"연극"}');
  perform public.send_couple_event_change(s1, ev, 'edit', jsonb_build_object('title', '뮤지컬', 'start_at', t0 + interval '2 hours', 'end_at', t0 + interval '3 hours', 'all_day', false, 'user_id', a));
  select count(*) into n from public.couple_event_changes_list(s1);
  select * into r from public.couple_event_changes_list(s1);
  rid := r.id;
  if n = 1 and r.mine and r.patch->>'title' = '뮤지컬' and not r.patch ? 'user_id' and r.now_values->>'title' = '영화' and r.title = '영화'
    then passes := passes + 1; res := res || 'T9 보냄·새것으로 대체 ok | '; else fails := fails + 1; res := res || 'T9 FAIL | '; end if;
  select count(*) into n from public.events e where e.id = ev and e.title = '영화';
  if n = 1 then passes := passes + 1; res := res || 'T10 답 전엔 그대로 ok | '; else fails := fails + 1; res := res || 'T10 FAIL | '; end if;
  begin perform public.answer_couple_event_change(rid, true); fails := fails + 1; res := res || 'T11 FAIL | ';
  exception when raise_exception then passes := passes + 1; res := res || 'T11 내 요청에 내가 답 못 함 ok | '; end;
  begin perform 1 from public.couple_event_changes; fails := fails + 1; res := res || 'T12 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T12 표 읽기 거절 ok | '; end;

  -- 남
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin perform public.couple_event_changes_list(s1); fails := fails + 1; res := res || 'T13 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T13 남은 못 봄 ok | '; end;
  begin perform public.answer_couple_event_change(rid, true); fails := fails + 1; res := res || 'T14 FAIL | ';
  exception when raise_exception then passes := passes + 1; res := res || 'T14 남은 못 답함 ok | '; end;
  begin perform public.send_couple_event_change(s1, ev, 'delete'); fails := fails + 1; res := res || 'T15 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T15 남은 못 보냄 ok | '; end;
  begin perform public.call_couple_partner(s1); fails := fails + 1; res := res || 'T16 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T16 남은 못 부름 ok | '; end;

  -- 일정 주인(b)이 그사이 장소를 바꾸고, 좋다고 한다 → 물어본 칸만 바뀐다
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  update public.events set location = '강남' where id = ev;
  perform public.answer_couple_event_change(rid, true, '무시될 글');
  select * into r from public.events where id = ev;
  if r.title = '뮤지컬' and r.location = '강남' and r.start_at = t0 + interval '2 hours' and r.user_id = b
    then passes := passes + 1; res := res || 'T17 수락 = 물어본 칸만 ok | '; else fails := fails + 1; res := res || 'T17 FAIL | '; end if;
  begin perform public.answer_couple_event_change(rid, false); fails := fails + 1; res := res || 'T18 FAIL | ';
  exception when raise_exception then passes := passes + 1; res := res || 'T18 두 번 답 못 함 ok | '; end;

  -- 지우기: 거절(이유) → 다시 물어 수락
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.clear_couple_event_change(rid);
  perform public.send_couple_event_change(s1, ev2, 'delete');
  select id into rid from public.couple_event_changes_list(s1) l where l.kind = 'delete';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  if public.cancel_couple_event_change(rid) then fails := fails + 1; res := res || 'T19 FAIL | '; else passes := passes + 1; res := res || 'T19 상대가 못 거둠 ok | '; end if;
  perform public.answer_couple_event_change(rid, false, ' 예약했어 ');
  if not exists (select 1 from public.couple_event_changes_list(s1)) then passes := passes + 1; res := res || 'T20 답한 쪽엔 안 보임 ok | '; else fails := fails + 1; res := res || 'T20 FAIL | '; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select * into r from public.couple_event_changes_list(s1);
  if r.status = 'declined' and r.reason = '예약했어' and exists (select 1 from public.events where id = ev2)
    then passes := passes + 1; res := res || 'T21 거절·이유 ok | '; else fails := fails + 1; res := res || 'T21 FAIL | '; end if;
  perform public.clear_couple_event_change(r.id);
  perform public.send_couple_event_change(s1, ev2, 'delete');
  select id into rid from public.couple_event_changes_list(s1);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.answer_couple_event_change(rid, true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select * into r from public.couple_event_changes_list(s1);
  if not exists (select 1 from public.events where id = ev2) and r.status = 'accepted' and r.title = '저녁'
    then passes := passes + 1; res := res || 'T22 지우기 수락·답 남음 ok | '; else fails := fails + 1; res := res || 'T22 FAIL | '; end if;

  -- 거두기
  perform public.send_couple_event_change(s1, ev, 'delete');
  select id into rid from public.couple_event_changes_list(s1) l where l.status = 'pending';
  if public.cancel_couple_event_change(rid) then passes := passes + 1; res := res || 'T23 거둠 ok | '; else fails := fails + 1; res := res || 'T23 FAIL | '; end if;

  -- 하루 20번
  for i in 1..15 loop perform public.send_couple_event_change(s1, ev, 'delete'); end loop;
  begin perform public.send_couple_event_change(s1, ev, 'delete'); fails := fails + 1; res := res || 'T24 FAIL | ';
  exception when raise_exception then passes := passes + 1; res := res || 'T24 하루 20번 ok | '; end;

  -- 부르기: 한 번 가고, 1분 안엔 안 가고, 1분 뒤엔 간다. 그림 부르기도 1분
  select * into r from public.call_couple_partner(s1);
  if r.sent and r.wait_seconds = 60 then passes := passes + 1; res := res || 'T25 부름 ok | '; else fails := fails + 1; res := res || 'T25 FAIL | '; end if;
  select * into r from public.call_couple_partner(s1);
  if not r.sent and r.wait_seconds between 1 and 60 then passes := passes + 1; res := res || 'T26 1분 안엔 안 감 ok | '; else fails := fails + 1; res := res || 'T26 FAIL | '; end if;
  if public.call_couple_to_draw(s1) and not public.call_couple_to_draw(s1) then passes := passes + 1; res := res || 'T27 그림 부르기 ok | '; else fails := fails + 1; res := res || 'T27 FAIL | '; end if;
  perform set_config('role', 'none', true);
  update public.notifications_queue q set created_at = now() - interval '61 seconds' where q.space_id = s1 and q.type in ('couple_call', 'couple_draw_call');
  perform set_config('role', 'authenticated', true);
  select * into r from public.call_couple_partner(s1);
  if r.sent and public.call_couple_to_draw(s1) then passes := passes + 1; res := res || 'T28 1분 뒤 다시 ok | '; else fails := fails + 1; res := res || 'T28 FAIL | '; end if;

  -- 알림
  perform set_config('role', 'none', true);
  select count(*) into n from public.notifications_queue q where q.space_id = s1 and q.type = 'couple_event_change' and q.recipient_user_id = b;
  if n = 20 then passes := passes + 1; res := res || 'T29 요청 알림 ok | '; else fails := fails + 1; res := res || 'T29 FAIL ' || n || ' | '; end if;
  select count(*) into n from public.notifications_queue q where q.space_id = s1 and q.type = 'couple_event_change_answer' and q.recipient_user_id = a and q.payload::text not like '%예약%';
  if n = 3 then passes := passes + 1; res := res || 'T30 답 알림·이유 없음 ok | '; else fails := fails + 1; res := res || 'T30 FAIL ' || n || ' | '; end if;
  select count(*) into n from public.notifications_queue q where q.space_id = s1 and q.type = 'event_deleted';
  if n = 0 then passes := passes + 1; res := res || 'T31 겹치는 알림 없음 ok | '; else fails := fails + 1; res := res || 'T31 FAIL ' || n || ' | '; end if;
  select count(*) into n from public.notifications_queue q where q.space_id = s1 and q.type = 'couple_call' and q.recipient_user_id = b;
  if n = 2 then passes := passes + 1; res := res || 'T32 부르기 알림 ok | '; else fails := fails + 1; res := res || 'T32 FAIL ' || n || ' | '; end if;

  -- 탈퇴(함께 지우기)는 막히지 않는다 · 끊긴 사이는 못 부른다
  delete from public.events where id = mine;
  update public.spaces set couple_ended_at = now(), couple_ended_by = a where id = s1;
  perform set_config('role', 'authenticated', true);
  begin perform public.call_couple_partner(s1); fails := fails + 1; res := res || 'T33 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T33 끊긴 뒤 못 부름 ok | '; end;

  raise exception 'RLS_TEST_RESULT: % 통과 / % 실패 — %', passes, fails, res;
end $$;
