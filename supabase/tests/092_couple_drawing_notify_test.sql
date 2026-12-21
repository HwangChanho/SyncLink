-- 092 손글씨 보내기·바로 발송 시험 (2026-12-21) — 092 본문 뒤에 붙여 한 요청으로 보낸다. 끝에서 예외로 전부 되돌린다.
do $$
declare
  a uuid; b uuid; c uuid; ids uuid[]; s1 uuid; n int; n0 int; j jsonb; r record;
  ok jsonb := '[{"c":1,"w":1,"p":[10,10,500,500]}]'::jsonb;
  res text := ''; fails int := 0; passes int := 0;
begin
  select array_agg(id) into ids from (
    select u.id from public.users u
    where not u.is_admin and not exists (select 1 from public.space_members m join public.spaces s on s.id = m.space_id
                                         where m.user_id = u.id and s.type = 'couple')
    order by u.created_at limit 3) x;
  a := ids[1]; b := ids[2]; c := ids[3];
  insert into public.spaces (name, type, invite_code, created_by) values ('시험1', 'couple', upper(substr(md5(random()::text), 1, 6)), a) returning id into s1;
  insert into public.space_members (space_id, user_id, role, color) values (s1, a, 'owner', '#EE8577'), (s1, b, 'member', '#93C1E0');
  select count(*) into n0 from net.http_request_queue;

  -- a 가 그림을 보냄 → 상대(b) 한 사람에게만 알림 + 바로 발송 요청
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.couple_drawings (space_id, sender_id, strokes) values (s1, a, ok);
  perform set_config('role', 'none', true);
  select count(*) into n from public.notifications_queue where space_id = s1 and type = 'couple_drawing' and recipient_user_id = b;
  if n = 1 and not exists (select 1 from public.notifications_queue where space_id = s1 and recipient_user_id = a)
    then passes := passes + 1; res := res || 'T1 상대에게만 알림 ok | '; else fails := fails + 1; res := res || 'T1 FAIL | '; end if;
  select count(*) - n0 into n from net.http_request_queue;
  if n = 1 then passes := passes + 1; res := res || 'T2 바로 발송 요청 ok | '; else fails := fails + 1; res := res || 'T2 FAIL ' || n || ' | '; end if;

  -- 연달아 보내면 안 간 앞 알림은 새것으로
  perform set_config('role', 'authenticated', true);
  insert into public.couple_drawings (space_id, sender_id, strokes) values (s1, a, ok);
  perform set_config('role', 'none', true);
  select count(*) into n from public.notifications_queue where space_id = s1 and type = 'couple_drawing';
  if n = 1 then passes := passes + 1; res := res || 'T3 알림 하나로 ok | '; else fails := fails + 1; res := res || 'T3 FAIL ' || n || ' | '; end if;

  -- 집기: 한 번 집은 줄은 다시 안 집힘 · 2분 지나면 다시
  select count(*) into n from public.claim_notifications(100, 5) q where q.space_id = s1;
  if n = 1 then passes := passes + 1; res := res || 'T4 집음 ok | '; else fails := fails + 1; res := res || 'T4 FAIL ' || n || ' | '; end if;
  select count(*) into n from public.claim_notifications(100, 5) q where q.space_id = s1;
  if n = 0 then passes := passes + 1; res := res || 'T5 두 번 안 집힘 ok | '; else fails := fails + 1; res := res || 'T5 FAIL | '; end if;
  update public.notifications_queue set claimed_at = now() - interval '3 minutes' where space_id = s1;
  select count(*) into n from public.claim_notifications(100, 5) q where q.space_id = s1;
  if n = 1 then passes := passes + 1; res := res || 'T6 멈춘 줄 다시 집힘 ok | '; else fails := fails + 1; res := res || 'T6 FAIL | '; end if;

  -- 잘못된 획·남의 이름·남의 커플
  perform set_config('role', 'authenticated', true);
  begin insert into public.couple_drawings (space_id, sender_id, strokes) values (s1, a, '[]'::jsonb);
    fails := fails + 1; res := res || 'T7 FAIL | ';
  exception when check_violation then passes := passes + 1; res := res || 'T7 빈 그림 거절 ok | '; end;
  begin insert into public.couple_drawings (space_id, sender_id, strokes) values (s1, b, ok);
    fails := fails + 1; res := res || 'T8 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T8 남의 이름 거절 ok | '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin insert into public.couple_drawings (space_id, sender_id, strokes) values (s1, c, ok);
    fails := fails + 1; res := res || 'T9 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T9 남의 커플 거절 ok | '; end;
  select count(*) into n from public.couple_drawings where space_id = s1;
  if n = 0 then passes := passes + 1; res := res || 'T10 남은 못 봄 ok | '; else fails := fails + 1; res := res || 'T10 FAIL | '; end if;
  begin perform public.claim_notifications(1, 5);
    fails := fails + 1; res := res || 'T11 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T11 회원은 못 집음 ok | '; end;

  -- 내보내기 자료
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  j := public.couple_archive(s1);
  if jsonb_array_length(j->'drawings') = 2 and (j->'drawings'->0->>'mine')::boolean = false and j->'drawings'->0->'strokes' = ok
    then passes := passes + 1; res := res || 'T12 내보내기에 그림 ok | '; else fails := fails + 1; res := res || 'T12 FAIL | '; end if;

  -- 끊긴 뒤에는 보내지 못함
  perform public.end_couple(s1);
  begin insert into public.couple_drawings (space_id, sender_id, strokes) values (s1, b, ok);
    fails := fails + 1; res := res || 'T13 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T13 끊긴 뒤 거절 ok | '; end;

  raise exception 'RLS_TEST_RESULT: PASS % / FAIL % — %', passes, fails, res;
end $$;
