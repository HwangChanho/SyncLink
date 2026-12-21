-- 090 연결 끊기·다시 잇기·지난 기록 시험 (2026-12-21)
--
-- 쓰는 법: 090_couple_end.sql 본문 뒤에 이 파일을 붙여 한 요청으로 보낸다.
--   맨 끝에서 일부러 예외를 내 전부 되돌린다 — 결과는 메시지의 «PASS n / FAIL n».
-- 등장인물(커플 공간에 들어간 적 없는 일반 사용자 3명): a·b 커플(s1) · c = 남이자 나중의 새 상대 · 그룹 공간 g 에 a·c
-- ============================================================================
do $$
declare
  a uuid; b uuid; c uuid; ids uuid[];
  s1 uuid; s2 uuid; s4 uuid; s5 uuid; g uuid; q1 smallint; q2 smallint;
  c1 text := upper(substr(md5(random()::text), 1, 6)); c2 text := upper(substr(md5(random()::text), 1, 6));
  c4 text := upper(substr(md5(random()::text), 1, 6));
  e_a uuid; e_b uuid; e_mine uuid; e_group uuid; e_new uuid; e_c uuid; t_a uuid; t_b uuid;
  n int; v text; r record; j jsonb; got uuid;
  res text := ''; fails int := 0; passes int := 0;
begin
  select array_agg(id) into ids from (
    select u.id from public.users u
    where not u.is_admin
      and not exists (select 1 from public.space_members m join public.spaces s on s.id = m.space_id
                      where m.user_id = u.id and s.type = 'couple')
    order by u.created_at limit 3) x;
  if array_length(ids, 1) < 3 then raise exception 'RLS_TEST_RESULT: 준비 실패 — 사용자 3명 부족'; end if;
  a := ids[1]; b := ids[2]; c := ids[3];
  select min(id), max(id) into q1, q2 from public.couple_questions;

  insert into public.spaces (name, type, invite_code, created_by) values ('시험1', 'couple', c1, a) returning id into s1;
  insert into public.spaces (name, type, invite_code, created_by) values ('시험g', 'group', upper(substr(md5(random()::text), 1, 6)), a) returning id into g;
  insert into public.space_members (space_id, user_id, role, color) values
    (s1, a, 'owner', '#EE8577'), (s1, b, 'member', '#93C1E0'), (g, a, 'owner', '#EE8577'), (g, c, 'member', '#93C1E0');
  update public.users set push_token = 'test-' || id, push_enabled = true, nickname = '가' where id = a;
  update public.users set push_token = 'test-' || id, push_enabled = true, nickname = '나' where id = b;

  insert into public.events (user_id, title, start_at, end_at) values (a, 'a둘의', now(), now()) returning id into e_a;
  insert into public.events (user_id, title, start_at, end_at) values (b, 'b둘의', now(), now()) returning id into e_b;
  insert into public.events (user_id, title, start_at, end_at) values (a, 'a나만', now(), now()) returning id into e_mine;
  insert into public.events (user_id, title, start_at, end_at) values (a, 'a그룹', now(), now()) returning id into e_group;
  insert into public.event_shares (event_id, space_id) values (e_a, s1), (e_b, s1), (e_group, g);
  insert into public.todos (user_id, title, content_type, space_id) values (a, 'a할일', 'todo', s1) returning id into t_a;
  insert into public.todos (user_id, title, content_type, space_id) values (b, 'b할일', 'todo', s1) returning id into t_b;
  insert into public.couple_photos (space_id, uploaded_by, taken_on, storage_path) values
    (s1, a, current_date, s1 || '/photos/a.jpg'), (s1, b, current_date, s1 || '/photos/b.jpg');
  insert into public.couple_answers (space_id, question_id, user_id, body) values (s1, q1, a, '가답'), (s1, q1, b, '나답'), (s1, q2, b, '나만답');
  insert into public.couple_locations (user_id, space_id, sharing_enabled) values (a, s1, false);

  -- ── 끊기 권한 ───────────────────────────────────────────────────────────────
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin
    perform public.end_couple(s1);
    fails := fails + 1; res := res || 'T1 FAIL(남이 끊음) | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T1 남은 못 끊음 ok | ';
  end;

  -- ── a 가 끊음 ──────────────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.end_couple(s1);
  perform set_config('role', 'none', true);
  select count(*) into n from public.spaces where id = s1 and couple_ended_at is not null and couple_ended_by = a;
  if n = 1 then passes := passes + 1; res := res || 'T2 끊김 표시 ok | '; else fails := fails + 1; res := res || 'T2 FAIL | '; end if;
  select count(*), min(type) || ':' || min(payload->>'actor_nickname') into n, v from public.notifications_queue
    where space_id = s1 and sent_at is null and recipient_user_id = b;
  if n = 1 and v = 'couple_ended:가' then passes := passes + 1; res := res || 'T3 상대에게 알림 하나만 ok | '; else fails := fails + 1; res := res || 'T3 FAIL(' || n || coalesce(v, '') || ') | '; end if;
  select count(*) into n from public.couple_locations where space_id = s1;
  if n = 0 then passes := passes + 1; res := res || 'T4 위치 지움 ok | '; else fails := fails + 1; res := res || 'T4 FAIL | '; end if;

  -- ── 끊긴 뒤 보이는 것(b) ────────────────────────────────────────────────────
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select string_agg(title, ',' order by title) into v from public.events where id in (e_a, e_b, e_mine);
  if v = 'b둘의' then passes := passes + 1; res := res || 'T5 내 일정만 남음 ok | '; else fails := fails + 1; res := res || 'T5 FAIL(' || coalesce(v, '') || ') | '; end if;
  select string_agg(title, ',') into v from public.todos where id in (t_a, t_b);
  if v = 'b할일' then passes := passes + 1; res := res || 'T6 내 할 일만 남음 ok | '; else fails := fails + 1; res := res || 'T6 FAIL(' || coalesce(v, '') || ') | '; end if;
  select count(*) into n from public.event_shares where event_id = e_b;
  if n = 0 then passes := passes + 1; res := res || 'T7 내 일정은 나만 보기 ok | '; else fails := fails + 1; res := res || 'T7 FAIL | '; end if;
  begin
    perform public.end_couple(s1);
    fails := fails + 1; res := res || 'T8 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T8 두 번 끊기 막힘 ok | ';
  end;
  select * into r from public.my_ended_couples();
  if r.space_id = s1 and r.ended_by = 'partner' and r.partner_nickname = '가' and r.photo_count = 2 and r.answer_count = 2 then
    passes := passes + 1; res := res || 'T9 상대가 끊은 기록 ok | ';
  else fails := fails + 1; res := res || 'T9 FAIL(' || row_to_json(r)::text || ') | '; end if;
  select count(*) into n from public.couple_photos where space_id = s1;
  if n = 2 then passes := passes + 1; res := res || 'T10 보관 중 사진 읽기 ok | '; else fails := fails + 1; res := res || 'T10 FAIL | '; end if;

  -- ── a: 옛 일정을 고쳐도 전 상대에게 알림이 안 간다 ──────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  update public.events set title = 'a고침', location = '새 집' where id = e_a;
  get diagnostics n = row_count;
  perform set_config('role', 'none', true);
  -- 한 트랜잭션 안에서는 now() 가 같아 «끊은 뒤»가 안 만들어진다 → 시각 트리거를 비켜 1초 뒤로 적는다
  execute 'alter table public.events disable trigger events_updated_at';
  update public.events set updated_at = now() + interval '1 second' where id = e_a;
  execute 'alter table public.events enable trigger events_updated_at';
  select n * 10 + count(*) into n from public.notifications_queue where space_id = s1 and type <> 'couple_ended';
  if n = 10 then passes := passes + 1; res := res || 'T11 끊은 뒤 알림 없음 ok | '; else fails := fails + 1; res := res || 'T11 FAIL(' || n || ') | '; end if;

  -- ── 내보내기 ───────────────────────────────────────────────────────────────
  perform set_config('role', 'authenticated', true);
  j := public.couple_archive(s1);
  if jsonb_array_length(j->'photos') = 2 and j->>'partner' = '나' and jsonb_array_length(j->'answers') = 1
     and j->'answers'->0->>'mine' = '가답' and j->'answers'->0->>'partner' = '나답' and jsonb_array_length(j->'events') = 2 then
    passes := passes + 1; res := res || 'T12 a 내보내기(안 답한 질문의 상대 답 없음) ok | ';
  else fails := fails + 1; res := res || 'T12 FAIL(' || j::text || ') | '; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  j := public.couple_archive(s1);
  if jsonb_array_length(j->'events') = 1 and j->'events'->0->>'title' = 'b둘의' and jsonb_array_length(j->'answers') = 2 then
    passes := passes + 1; res := res || 'T13 끊은 뒤 고친 상대 일정은 안 나감 ok | ';
  else fails := fails + 1; res := res || 'T13 FAIL(' || j::text || ') | '; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin
    j := public.couple_archive(s1);
    fails := fails + 1; res := res || 'T14 FAIL(남이 내보냄) | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T14 남은 못 내보냄 ok | ';
  end;
  select count(*) into n from public.events where id = e_group;
  if n = 1 then passes := passes + 1; res := res || 'T15 그룹 공유는 그대로 ok | '; else fails := fails + 1; res := res || 'T15 FAIL | '; end if;
  begin
    perform public.accept_couple_invite(c1, '#93C1E0');
    fails := fails + 1; res := res || 'T16 FAIL | ';
  exception when others then
    if sqlerrm = 'couple_ended' then passes := passes + 1; res := res || 'T16 끊긴 공간 초대 막힘 ok | '; else fails := fails + 1; res := res || 'T16 FAIL(' || sqlerrm || ') | '; end if;
  end;

  -- ── 같은 두 사람이 다시 연결 ─────────────────────────────────────────────────
  perform set_config('role', 'none', true);
  insert into public.spaces (name, type, invite_code, created_by) values ('시험2', 'couple', c2, a) returning id into s2;
  insert into public.space_members (space_id, user_id, role, color) values (s2, a, 'owner', '#EE8577');
  insert into public.events (user_id, title, start_at, end_at) values (a, 'a새일정', now(), now()) returning id into e_new;
  insert into public.event_shares (event_id, space_id) values (e_new, s2), (e_a, s2);
  insert into public.couple_answers (space_id, question_id, user_id, body) values (s2, q1, a, '가 새답');
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  begin
    perform public.end_couple(s2);
    fails := fails + 1; res := res || 'T17 FAIL | ';
  exception when others then
    if sqlerrm = 'no_partner' then passes := passes + 1; res := res || 'T17 혼자면 못 끊음 ok | '; else fails := fails + 1; res := res || 'T17 FAIL(' || sqlerrm || ') | '; end if;
  end;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  got := public.accept_couple_invite(c2, '#93C1E0');
  select string_agg(title, ',' order by title) into v from public.events where id in (e_a, e_b, e_new, e_mine);
  if got = s1 and v = 'a고침,a새일정,b둘의' then passes := passes + 1; res := res || 'T18 되살리기·기다리던 일정 합침 ok | ';
  else fails := fails + 1; res := res || 'T18 FAIL(' || coalesce(v, '') || ') | '; end if;
  perform set_config('role', 'none', true);
  select count(*) into n from public.spaces where id = s2;
  select n * 10 + count(*) into n from public.spaces where id = s1 and couple_ended_at is null and couple_ended_by is null;
  if n = 1 then passes := passes + 1; res := res || 'T19 옛 공간 되살고 새 공간 정리 ok | '; else fails := fails + 1; res := res || 'T19 FAIL(' || n || ') | '; end if;
  select body into v from public.couple_answers where space_id = s1 and question_id = q1 and user_id = a;
  if v = '가답' then passes := passes + 1; res := res || 'T20 옛 답 지킴 ok | '; else fails := fails + 1; res := res || 'T20 FAIL(' || v || ') | '; end if;

  -- ── 다시 끊고 새 사람과 연결 ─────────────────────────────────────────────────
  perform set_config('role', 'authenticated', true);
  perform public.end_couple(s1);
  perform set_config('role', 'none', true);
  insert into public.spaces (name, type, invite_code, created_by) values ('시험4', 'couple', c4, a) returning id into s4;
  insert into public.spaces (name, type, invite_code, created_by) values ('시험5', 'couple', upper(substr(md5(random()::text), 1, 6)), c) returning id into s5;
  insert into public.space_members (space_id, user_id, role, color) values (s4, a, 'owner', '#EE8577'), (s5, c, 'owner', '#EE8577');
  insert into public.events (user_id, title, start_at, end_at) values (c, 'c일정', now(), now()) returning id into e_c;
  insert into public.event_shares (event_id, space_id) values (e_c, s5);
  insert into public.couple_photos (space_id, uploaded_by, taken_on, storage_path) values (s5, c, current_date, s5 || '/photos/c.jpg');
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  got := public.accept_couple_invite(c4, '#93C1E0');
  select count(*) into n from public.events where id in (e_a, e_b, e_new, e_mine);
  if got = s4 and n = 0 then passes := passes + 1; res := res || 'T21 새 상대에게 옛 일정 안 보임 ok | '; else fails := fails + 1; res := res || 'T21 FAIL(' || n || ') | '; end if;
  select count(*) into n from public.my_ended_couples() x where x.space_id = s5 and x.photo_count = 1;
  if n = 1 then passes := passes + 1; res := res || 'T22 혼자 올린 사진은 지난 기록에 ok | '; else fails := fails + 1; res := res || 'T22 FAIL | '; end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  select string_agg(title, ',' order by title) into v from public.events where id in (e_a, e_b, e_c);
  if v = 'a고침,c일정' then passes := passes + 1; res := res || 'T23 혼자 넣은 일정은 둘의 것으로 ok | '; else fails := fails + 1; res := res || 'T23 FAIL(' || coalesce(v, '') || ') | '; end if;

  -- ── 90일 뒤 삭제(purge-ended-couples 가 하는 것) ──────────────────────────────
  perform set_config('role', 'none', true);
  update public.spaces set couple_ended_at = now() - interval '91 days' where id = s1;
  perform set_config('role', 'authenticated', true);
  select count(*) into n from public.my_ended_couples();
  if n = 0 then passes := passes + 1; res := res || 'T24 90일 지난 기록 안 보임 ok | '; else fails := fails + 1; res := res || 'T24 FAIL | '; end if;
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  delete from public.spaces where id = s1 and type = 'couple' and couple_ended_at < now() - interval '90 days';
  get diagnostics n = row_count;
  perform set_config('role', 'none', true);
  if n = 1 and not exists (select 1 from public.couple_photos where space_id = s1)
     and (select count(*) from public.events where id in (e_a, e_b, e_new)) = 3
     and (select count(*) from public.todos where id in (t_a, t_b) and space_id is null) = 2 then
    passes := passes + 1; res := res || 'T25 공간 삭제 뒤 각자 일정·할 일 남음 ok | ';
  else fails := fails + 1; res := res || 'T25 FAIL(' || n || ') | '; end if;

  raise exception 'RLS_TEST_RESULT: PASS % / FAIL % :: %', passes, fails, res;
end;
$$;
