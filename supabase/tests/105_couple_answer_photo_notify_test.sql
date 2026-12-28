-- 105 답·사진 알림 시험 (2026-12-28) — 105 본문 뒤에 붙여 한 요청으로 보낸다. 끝에서 예외로 전부 되돌린다.
do $$
declare
  a uuid; b uuid; c uuid; ids uuid[]; s1 uuid; solo uuid; q smallint; n int; j jsonb;
  res text := ''; fails int := 0; passes int := 0;
begin
  select array_agg(id) into ids from (
    select u.id from public.users u
    where not u.is_admin and not exists (select 1 from public.space_members m join public.spaces s on s.id = m.space_id
                                         where m.user_id = u.id and s.type = 'couple')
    order by u.created_at limit 3) x;
  if coalesce(array_length(ids, 1), 0) < 3 then raise exception 'RLS_TEST_RESULT: 준비 실패 — 사용자 3명 부족'; end if;
  a := ids[1]; b := ids[2]; c := ids[3];
  select min(id) into q from public.couple_questions;
  insert into public.spaces (name, type, invite_code, created_by) values ('시험1', 'couple', upper(substr(md5(random()::text), 1, 6)), a) returning id into s1;
  insert into public.space_members (space_id, user_id, role, color) values (s1, a, 'owner', '#EE8577'), (s1, b, 'member', '#93C1E0');
  insert into public.spaces (name, type, invite_code, created_by) values ('혼자', 'couple', upper(substr(md5(random()::text), 1, 6)), c) returning id into solo;
  insert into public.space_members (space_id, user_id, role, color) values (solo, c, 'owner', '#EE8577');

  -- a 가 앱과 같은 권한·같은 문장(upsert)으로 답한다
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.couple_answers (space_id, question_id, user_id, body) values (s1, q, a, '비밀 답')
    on conflict (space_id, question_id, user_id) do update set body = excluded.body;
  insert into public.couple_answers (space_id, question_id, user_id, body) values (s1, q, a, '고친 답')
    on conflict (space_id, question_id, user_id) do update set body = excluded.body;
  perform set_config('role', 'none', true);
  select count(*) into n from public.notifications_queue where space_id = s1 and type = 'couple_answer';
  if n = 1 then passes := passes + 1; res := res || 'T1 답 한 번·고침은 조용 ok | '; else fails := fails + 1; res := res || 'T1 FAIL ' || n || ' | '; end if;
  select payload into j from public.notifications_queue where space_id = s1 and type = 'couple_answer' and recipient_user_id = b and actor_user_id = a;
  if j ->> 'opened' = 'false' and j::text not like '%답%' then passes := passes + 1; res := res || 'T2 받는 이=상대·글 없음 ok | '; else fails := fails + 1; res := res || 'T2 FAIL ' || coalesce(j::text, '없음') || ' | '; end if;

  -- b 도 답하면 a 에게 «열렸다»
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  insert into public.couple_answers (space_id, question_id, user_id, body) values (s1, q, b, '나도');
  -- b 가 사진 세 장
  for i in 1..3 loop
    insert into public.couple_photos (space_id, uploaded_by, taken_on, storage_path) values (s1, b, current_date, s1::text || '/photos/t' || i || '.jpg');
  end loop;
  perform set_config('role', 'none', true);
  select payload into j from public.notifications_queue where space_id = s1 and type = 'couple_answer' and recipient_user_id = a;
  if j ->> 'opened' = 'true' then passes := passes + 1; res := res || 'T3 둘 다 답함 ok | '; else fails := fails + 1; res := res || 'T3 FAIL | '; end if;
  select count(*) into n from public.notifications_queue where space_id = s1 and type = 'couple_photo' and recipient_user_id = a and actor_user_id = b;
  if n = 1 then passes := passes + 1; res := res || 'T4 사진 3장에 한 번 ok | '; else fails := fails + 1; res := res || 'T4 FAIL ' || n || ' | '; end if;

  -- 10분이 지나면 다시, 상대가 올린 것은 따로
  update public.notifications_queue set created_at = now() - interval '11 minutes' where space_id = s1 and type = 'couple_photo';
  insert into public.couple_photos (space_id, uploaded_by, taken_on, storage_path) values (s1, b, current_date, s1::text || '/photos/t4.jpg'), (s1, a, current_date, s1::text || '/photos/t5.jpg');
  select count(*) into n from public.notifications_queue where space_id = s1 and type = 'couple_photo' and created_at = now();
  if n = 2 then passes := passes + 1; res := res || 'T5 10분 뒤·사람마다 ok | '; else fails := fails + 1; res := res || 'T5 FAIL ' || n || ' | '; end if;

  -- 혼자면 없음, 합쳐도 뒤늦게 울리지 않음
  insert into public.couple_answers (space_id, question_id, user_id, body) values (solo, q, c, '혼자');
  insert into public.couple_photos (space_id, uploaded_by, taken_on, storage_path) values (solo, c, current_date, solo::text || '/photos/t6.jpg');
  if not exists (select 1 from public.notifications_queue where space_id = solo) then passes := passes + 1; res := res || 'T6 혼자면 없음 ok | '; else fails := fails + 1; res := res || 'T6 FAIL | '; end if;

  -- 끊긴 연결이면 없음
  select count(*) into n from public.notifications_queue where space_id = s1;
  update public.spaces set couple_ended_at = now() where id = s1;
  insert into public.couple_answers (space_id, question_id, user_id, body) values (s1, q + 1, a, '끊긴 뒤');
  if (select count(*) from public.notifications_queue where space_id = s1) = n then passes := passes + 1; res := res || 'T7 끊기면 없음 ok | '; else fails := fails + 1; res := res || 'T7 FAIL | '; end if;

  raise exception 'RLS_TEST_RESULT: 통과 % 실패 % — %', passes, fails, res;
end $$;
