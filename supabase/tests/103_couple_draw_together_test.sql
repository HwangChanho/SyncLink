-- 103 함께 그리기 시험 (2026-12-25) — 103 본문 뒤에 붙여 한 요청으로 보낸다. 끝에서 예외로 전부 되돌린다.
do $$
declare
  a uuid; b uuid; c uuid; ids uuid[]; s1 uuid; s2 uuid; p1 uuid; p2 uuid; n int; ok boolean; res text := ''; fails int := 0; passes int := 0;
begin
  select array_agg(id) into ids from (
    select u.id from public.users u
    where not u.is_admin and not exists (select 1 from public.space_members m join public.spaces s on s.id = m.space_id
                                         where m.user_id = u.id and s.type = 'couple')
    order by u.created_at limit 3) x;
  a := ids[1]; b := ids[2]; c := ids[3];
  insert into public.spaces (name, type, invite_code, created_by) values ('시험1', 'couple', upper(substr(md5(random()::text), 1, 6)), a) returning id into s1;
  insert into public.space_members (space_id, user_id, role, color) values (s1, a, 'owner', '#EE8577'), (s1, b, 'member', '#93C1E0');
  insert into public.spaces (name, type, invite_code, created_by) values ('시험2', 'couple', upper(substr(md5(random()::text), 1, 6)), c) returning id into s2;
  insert into public.space_members (space_id, user_id, role, color) values (s2, c, 'owner', '#EE8577');
  insert into public.couple_photos (space_id, uploaded_by, taken_on, storage_path) values (s1, a, current_date, s1 || '/photos/t1.jpg') returning id into p1;
  insert into public.couple_photos (space_id, uploaded_by, taken_on, storage_path) values (s2, c, current_date, s2 || '/photos/t2.jpg') returning id into p2;

  -- 통로: 구성원은 들어옴 · 남·모르는 이름은 막힘
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  if public.can_use_couple_draw_topic('couple-draw:' || s1) and not public.can_use_couple_draw_topic('couple-draw:' || s2)
     and not public.can_use_couple_draw_topic('couple-draw:x') and not public.can_use_couple_draw_topic('room:' || s1)
     and public.can_use_couple_draw_topic(null) is not true
    then passes := passes + 1; res := res || 'T1 통로 이름 ok | '; else fails := fails + 1; res := res || 'T1 FAIL | '; end if;

  -- 실시간 서버가 하는 것과 같은 쓰기 — 구성원은 되고 남은 거절
  perform set_config('realtime.topic', 'couple-draw:' || s1, true);
  begin insert into realtime.messages (topic, extension, event, payload, private) values ('couple-draw:' || s1, 'broadcast', 't', '{}', true);
    passes := passes + 1; res := res || 'T2 구성원 말하기 ok | ';
  exception when others then fails := fails + 1; res := res || 'T2 FAIL ' || sqlerrm || ' | '; end;
  select count(*) into n from realtime.messages where topic = 'couple-draw:' || s1;
  if n = 1 then passes := passes + 1; res := res || 'T3 구성원 듣기 ok | '; else fails := fails + 1; res := res || 'T3 FAIL ' || n || ' | '; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin insert into realtime.messages (topic, extension, event, payload, private) values ('couple-draw:' || s1, 'broadcast', 't', '{}', true);
    fails := fails + 1; res := res || 'T4 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T4 남 말하기 거절 ok | '; end;
  select count(*) into n from realtime.messages where topic = 'couple-draw:' || s1;
  if n = 0 then passes := passes + 1; res := res || 'T5 남 듣기 막힘 ok | '; else fails := fails + 1; res := res || 'T5 FAIL ' || n || ' | '; end if;
  begin perform public.call_couple_to_draw(s1); fails := fails + 1; res := res || 'T6 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T6 남 부르기 거절 ok | '; end;

  -- 바탕 사진: 내 공간 것만
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin insert into public.couple_drawings (space_id, sender_id, strokes, photo_id) values (s1, a, '[{"c":0,"w":1,"p":[1,1]}]', p1);
    passes := passes + 1; res := res || 'T7 사진 그림 ok | ';
  exception when others then fails := fails + 1; res := res || 'T7 FAIL ' || sqlerrm || ' | '; end;
  begin insert into public.couple_drawings (space_id, sender_id, strokes, photo_id) values (s1, a, '[{"c":0,"w":1,"p":[1,1]}]', p2);
    fails := fails + 1; res := res || 'T8 FAIL | ';
  exception when foreign_key_violation then passes := passes + 1; res := res || 'T8 남의 사진 거절 ok | '; end;
  -- 옛 앱처럼 photo_id 없이
  insert into public.couple_drawings (space_id, sender_id, strokes) values (s1, a, '[{"c":0,"w":1,"p":[1,1]}]');
  -- 사진을 지우면 획은 남는다
  delete from public.couple_photos where id = p1;
  perform set_config('role', 'none', true);
  select count(*) into n from public.couple_drawings where space_id = s1 and photo_id is null;
  if n = 2 then passes := passes + 1; res := res || 'T9 사진 지워도 획 남음 ok | '; else fails := fails + 1; res := res || 'T9 FAIL ' || n || ' | '; end if;

  -- 부르기: 상대에게만 · 10분에 한 번
  perform set_config('role', 'authenticated', true);
  ok := public.call_couple_to_draw(s1) and not public.call_couple_to_draw(s1);
  perform set_config('role', 'none', true);
  select count(*) into n from public.notifications_queue where space_id = s1 and type = 'couple_draw_call' and recipient_user_id = b;
  if ok and n = 1 then passes := passes + 1; res := res || 'T10 부르기 한 번 ok | '; else fails := fails + 1; res := res || 'T10 FAIL ' || n || ' | '; end if;
  update public.notifications_queue set created_at = now() - interval '11 minutes' where space_id = s1 and type = 'couple_draw_call';
  perform set_config('role', 'authenticated', true);
  if public.call_couple_to_draw(s1) then passes := passes + 1; res := res || 'T11 10분 뒤 다시 ok | '; else fails := fails + 1; res := res || 'T11 FAIL | '; end if;

  -- 끊긴 뒤에는 통로도 부르기도 막힘
  perform set_config('role', 'none', true);
  update public.spaces set couple_ended_at = now(), couple_ended_by = b where id = s1;
  perform set_config('role', 'authenticated', true);
  if not public.can_use_couple_draw_topic('couple-draw:' || s1) then passes := passes + 1; res := res || 'T12 끊긴 뒤 막힘 ok | '; else fails := fails + 1; res := res || 'T12 FAIL | '; end if;
  begin perform public.call_couple_to_draw(s1); fails := fails + 1; res := res || 'T13 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T13 끊긴 뒤 부르기 거절 ok | '; end;
  -- 로그인 안 한 사람
  perform set_config('role', 'anon', true);
  begin perform public.can_use_couple_draw_topic('couple-draw:' || s1); fails := fails + 1; res := res || 'T14 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T14 로그인 전 막힘 ok | '; end;

  raise exception 'RLS_TEST_RESULT: PASS % / FAIL % — %', passes, fails, res;
end $$;
