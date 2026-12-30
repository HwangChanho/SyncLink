-- 109 약속 잡기 시험 (2026-12-30) — 109 본문 뒤에 붙여 한 요청으로 보낸다. 끝에서 예외로 전부 되돌린다.
do $$
declare
  a uuid; b uuid; c uuid; ids uuid[]; s1 uuid; solo uuid; n int; rid uuid; ev uuid; r record; ok boolean;
  res text := ''; fails int := 0; passes int := 0;
  d date := (now() at time zone 'Asia/Seoul')::date + 7;
  t0 timestamptz := ((now() at time zone 'Asia/Seoul')::date + 7)::timestamp at time zone 'Asia/Seoul';
begin
  select array_agg(id) into ids from (
    select u.id from public.users u
    where not u.is_admin and not exists (select 1 from public.space_members m join public.spaces s on s.id = m.space_id
                                         where m.user_id = u.id and s.type = 'couple')
    order by u.created_at limit 3) x;
  if coalesce(array_length(ids, 1), 0) < 3 then raise exception 'RLS_TEST_RESULT: 준비 실패 — 사용자 3명 부족'; end if;
  a := ids[1]; b := ids[2]; c := ids[3];
  -- 받는 사람이 알림을 받는 상태라야 겹치는 «일정 추가» 알림을 빼는지 볼 수 있다
  update public.users set push_token = 'ExponentPushToken[test-109]', push_enabled = true, default_reminder_minutes = case when id = a then '{10,60}'::int[] else '{}'::int[] end where id in (a, b);
  insert into public.spaces (name, type, invite_code, created_by) values ('시험1', 'couple', upper(substr(md5(random()::text), 1, 6)), a) returning id into s1;
  insert into public.space_members (space_id, user_id, role, color) values (s1, a, 'owner', '#EE8577'), (s1, b, 'member', '#93C1E0');
  insert into public.spaces (name, type, invite_code, created_by) values ('혼자', 'couple', upper(substr(md5(random()::text), 1, 6)), c) returning id into solo;
  insert into public.space_members (space_id, user_id, role, color) values (solo, c, 'owner', '#EE8577');
  perform set_config('role', 'authenticated', true);

  -- a 가 청한다 → b 에게 보인다
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.send_couple_date_request(s1, E' 영화 보기\n', d, t0, t0 + interval '1 day' - interval '1 second', true);
  select id into rid from public.couple_date_requests_list(s1) l where l.mine and l.title = '영화 보기' and l.status = 'pending';
  if rid is not null then passes := passes + 1; res := res || 'T1 보냄 ok | '; else fails := fails + 1; res := res || 'T1 FAIL | '; end if;
  begin perform public.answer_couple_date_request(rid, true); fails := fails + 1; res := res || 'T2 FAIL | ';
  exception when raise_exception then passes := passes + 1; res := res || 'T2 내 요청에 내가 답 못 함 ok | '; end;

  -- 남은 못 보고 답도 못 한다
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin perform public.couple_date_requests_list(s1); fails := fails + 1; res := res || 'T3 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T3 남은 못 봄 ok | '; end;
  begin perform public.answer_couple_date_request(rid, true); fails := fails + 1; res := res || 'T4 FAIL | ';
  exception when raise_exception then passes := passes + 1; res := res || 'T4 남은 못 답함 ok | '; end;
  if not public.cancel_couple_date_request(rid) then passes := passes + 1; res := res || 'T5 남은 못 거둠 ok | '; else fails := fails + 1; res := res || 'T5 FAIL | '; end if;
  begin perform public.send_couple_date_request(solo, '글', d, t0, t0, true); fails := fails + 1; res := res || 'T6 FAIL | ';
  exception when raise_exception then passes := passes + 1; res := res || 'T6 혼자면 거절 ok | '; end;
  begin perform 1 from public.couple_date_requests; fails := fails + 1; res := res || 'T7 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T7 표 읽기 거절 ok | '; end;

  -- b 가 좋다고 한다 → 일정 하나 · 두 번 답 못 함
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  if public.cancel_couple_date_request(rid) then fails := fails + 1; res := res || 'T8 FAIL | '; else passes := passes + 1; res := res || 'T8 상대가 못 거둠 ok | '; end if;
  ev := public.answer_couple_date_request(rid, true, '무시될 글');
  -- 상대가 넣은 일정이 b 에게 보이는지는 실제 RLS 로 본다
  select count(*) into n from public.events e where e.id = ev and e.user_id = a and e.all_day and e.start_at = t0;
  if n = 1 then passes := passes + 1; res := res || 'T9 일정 생김·b 에게 보임 ok | '; else fails := fails + 1; res := res || 'T9 FAIL | '; end if;
  begin perform public.answer_couple_date_request(rid, false, '마음 바뀜'); fails := fails + 1; res := res || 'T10 FAIL | ';
  exception when raise_exception then passes := passes + 1; res := res || 'T10 두 번 답 못 함 ok | '; end;
  if not exists (select 1 from public.couple_date_requests_list(s1)) then passes := passes + 1; res := res || 'T11 답한 사람 목록 비움 ok | '; else fails := fails + 1; res := res || 'T11 FAIL | '; end if;

  -- a 는 답을 보고 확인한다
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select * into r from public.couple_date_requests_list(s1) l where l.id = rid;
  if r.status = 'accepted' and r.event_id = ev and r.reason is null then passes := passes + 1; res := res || 'T12 답 보임 ok | '; else fails := fails + 1; res := res || 'T12 FAIL | '; end if;
  if not public.cancel_couple_date_request(rid) then passes := passes + 1; res := res || 'T13 답 온 뒤 못 거둠 ok | '; else fails := fails + 1; res := res || 'T13 FAIL | '; end if;
  perform public.clear_couple_date_request(rid);
  if not exists (select 1 from public.couple_date_requests_list(s1)) and exists (select 1 from public.events e where e.id = ev)
    then passes := passes + 1; res := res || 'T14 확인하면 요청만 사라짐 ok | '; else fails := fails + 1; res := res || 'T14 FAIL | '; end if;

  -- 거절 + 이유 · 거두기
  perform public.send_couple_date_request(s1, '등산', d, t0 + interval '9 hours', t0 + interval '10 hours', false);
  select id into rid from public.couple_date_requests_list(s1);
  perform public.clear_couple_date_request(rid);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  if public.answer_couple_date_request(rid, false, '  그날 출장이야 ') is null then passes := passes + 1; res := res || 'T15 거절 ok | '; else fails := fails + 1; res := res || 'T15 FAIL | '; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select * into r from public.couple_date_requests_list(s1);
  if r.status = 'declined' and r.reason = '그날 출장이야' and r.event_id is null then passes := passes + 1; res := res || 'T16 이유 보임 ok | '; else fails := fails + 1; res := res || 'T16 FAIL | '; end if;
  perform public.clear_couple_date_request(rid);
  perform public.send_couple_date_request(s1, '거둘 것', d, t0, t0, true);
  select id into rid from public.couple_date_requests_list(s1);
  -- 거두는 것과 읽는 것은 문장을 나눈다(한 문장 안에서는 지운 줄이 아직 보인다)
  ok := public.cancel_couple_date_request(rid);
  if ok and not exists (select 1 from public.couple_date_requests_list(s1))
    then passes := passes + 1; res := res || 'T17 거두기 ok | '; else fails := fails + 1; res := res || 'T17 FAIL | '; end if;

  -- 틀린 날짜 · 지난 날 · 빈 글
  begin perform public.send_couple_date_request(s1, '글', d + 5, t0, t0, true); fails := fails + 1; res := res || 'T18 FAIL | ';
  exception when raise_exception then passes := passes + 1; res := res || 'T18 날짜·시각 어긋남 거절 ok | '; end;
  begin perform public.send_couple_date_request(s1, '글', d - 9, t0 - interval '9 days', t0 - interval '9 days', true); fails := fails + 1; res := res || 'T19 FAIL | ';
  exception when raise_exception then passes := passes + 1; res := res || 'T19 지난 날 거절 ok | '; end;
  begin perform public.send_couple_date_request(s1, E' \n', d, t0, t0, true); fails := fails + 1; res := res || 'T20 FAIL | ';
  exception when check_violation then passes := passes + 1; res := res || 'T20 빈 글 거절 ok | '; end;

  -- 하루 20건(보내고 거두기를 되풀이해도) — 지금까지 3건
  for i in 1..17 loop perform public.send_couple_date_request(s1, '글', d, t0, t0, true); end loop;
  begin perform public.send_couple_date_request(s1, '글', d, t0, t0, true); fails := fails + 1; res := res || 'T21 FAIL | ';
  exception when raise_exception then passes := passes + 1; res := res || 'T21 하루 20건 ok | '; end;

  -- 알림: 요청은 b, 답은 a. 겹치는 «일정 추가»는 없고, 이유는 안 실린다
  perform set_config('role', 'none', true);
  select count(*) into n from public.notifications_queue q where q.space_id = s1 and q.type = 'couple_date_request' and q.recipient_user_id = b;
  if n = 20 then passes := passes + 1; res := res || 'T22 요청 알림 ok | '; else fails := fails + 1; res := res || 'T22 FAIL ' || n || ' | '; end if;
  select count(*) into n from public.notifications_queue q where q.space_id = s1 and q.type = 'couple_date_answer' and q.recipient_user_id = a and q.payload::text not like '%출장%';
  if n = 2 then passes := passes + 1; res := res || 'T23 답 알림·이유 없음 ok | '; else fails := fails + 1; res := res || 'T23 FAIL ' || n || ' | '; end if;
  if not exists (select 1 from public.notifications_queue q where q.space_id = s1 and q.type = 'event_added')
    then passes := passes + 1; res := res || 'T24 겹치는 알림 없음 ok | '; else fails := fails + 1; res := res || 'T24 FAIL | '; end if;

  select count(*) into n from public.event_reminders x where x.event_id = ev and x.user_id = a;
  if n = 2 and not exists (select 1 from public.event_reminders x where x.event_id = ev and x.user_id = b)
    then passes := passes + 1; res := res || 'T26 각자 기본 알림 ok | '; else fails := fails + 1; res := res || 'T26 FAIL ' || n || ' | '; end if;

  -- 끊긴 사이
  update public.spaces set couple_ended_at = now(), couple_ended_by = a where id = s1;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin perform public.couple_date_requests_list(s1); fails := fails + 1; res := res || 'T25 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T25 끊긴 뒤 못 봄 ok | '; end;

  raise exception 'RLS_TEST_RESULT: % 통과 / % 실패 — %', passes, fails, res;
end $$;
