-- ============================================================================
-- 088 커플 일정 둘 다 수정·삭제 시험 (2026-12-21)
--
-- 쓰는 법: 088_couple_event_edit.sql 본문 뒤에 이 파일을 붙여 한 요청으로 보낸다.
--   맨 끝에서 일부러 예외를 내 전부 되돌린다 — 결과는 메시지의 «PASS n / FAIL n».
-- 등장인물(커플 공간에 들어간 적 없는 일반 사용자 3명): a·b 커플(공간1) · c 는 남(그룹 공간 g 에서 a 와 같이)
-- ============================================================================
do $$
declare
  a uuid; b uuid; c uuid;
  s1 uuid; g uuid;
  e_shared uuid; e_private uuid; e_group uuid; e_del uuid;
  ids uuid[]; n int; v text; v_actor uuid;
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

  insert into public.spaces (name, type, invite_code, created_by)
    values ('시험1', 'couple', upper(substr(md5(random()::text), 1, 6)), a) returning id into s1;
  insert into public.spaces (name, type, invite_code, created_by)
    values ('시험2', 'group', upper(substr(md5(random()::text), 1, 6)), a) returning id into g;
  insert into public.space_members (space_id, user_id, role, color) values
    (s1, a, 'owner', '#EE8577'), (s1, b, 'member', '#93C1E0'), (g, a, 'owner', '#EE8577'), (g, c, 'member', '#93C1E0');
  -- 알림 큐 시험용: 받을 수 있는 상태(전부 되돌린다)
  update public.users set push_token = 'test-' || id, push_enabled = true where id in (a, b);

  insert into public.events (user_id, title, start_at, end_at) values (a, '둘의', now(), now() + interval '1 hour') returning id into e_shared;
  insert into public.events (user_id, title, start_at, end_at) values (a, '나만', now(), now() + interval '1 hour') returning id into e_private;
  insert into public.events (user_id, title, start_at, end_at) values (a, '그룹', now(), now() + interval '1 hour') returning id into e_group;
  insert into public.events (user_id, title, start_at, end_at) values (a, '지울것', now(), now() + interval '1 hour') returning id into e_del;
  insert into public.event_shares (event_id, space_id) values (e_shared, s1), (e_group, g), (e_del, s1);
  delete from public.notifications_queue where space_id in (s1, g);

  perform set_config('role', 'authenticated', true);

  -- ── 상대(b) ────────────────────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  update public.events set title = '상대가 고침', location = '한강' where id = e_shared;
  get diagnostics n = row_count;
  if n = 1 then passes := passes + 1; res := res || 'T1 상대 수정 ok | '; else fails := fails + 1; res := res || 'T1 FAIL(' || n || ') | '; end if;

  update public.events set title = 'x' where id = e_private;
  get diagnostics n = row_count;
  if n = 0 then passes := passes + 1; res := res || 'T2 나만 보기 수정 막힘 ok | '; else fails := fails + 1; res := res || 'T2 FAIL | '; end if;

  delete from public.events where id = e_private;
  get diagnostics n = row_count;
  if n = 0 then passes := passes + 1; res := res || 'T3 나만 보기 삭제 막힘 ok | '; else fails := fails + 1; res := res || 'T3 FAIL | '; end if;

  begin
    update public.events set user_id = b where id = e_shared;
    fails := fails + 1; res := res || 'T4 FAIL(주인 바뀜) | ';
  exception when others then
    if sqlstate = '42501' then passes := passes + 1; res := res || 'T4 주인 바꾸기 막힘 ok | ';
    else fails := fails + 1; res := res || 'T4 FAIL(' || sqlerrm || ') | '; end if;
  end;

  begin
    delete from public.event_shares where event_id = e_shared;
    get diagnostics n = row_count;
    if n = 0 then passes := passes + 1; res := res || 'T5 상대는 공유 못 끔 ok | '; else fails := fails + 1; res := res || 'T5 FAIL | '; end if;
  end;

  delete from public.events where id = e_del;
  get diagnostics n = row_count;
  if n = 1 then passes := passes + 1; res := res || 'T6 상대 삭제 ok | '; else fails := fails + 1; res := res || 'T6 FAIL(' || n || ') | '; end if;

  -- ── 남(c · 그룹 공간만 같이) ────────────────────────────────────────────────
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  update public.events set title = 'x' where id in (e_group, e_shared, e_private);
  get diagnostics n = row_count;
  if n = 0 then passes := passes + 1; res := res || 'T7 그룹 구성원·남 수정 막힘 ok | '; else fails := fails + 1; res := res || 'T7 FAIL(' || n || ') | '; end if;
  delete from public.events where id in (e_group, e_shared, e_private);
  get diagnostics n = row_count;
  if n = 0 then passes := passes + 1; res := res || 'T8 그룹 구성원·남 삭제 막힘 ok | '; else fails := fails + 1; res := res || 'T8 FAIL(' || n || ') | '; end if;

  -- ── 알림 «누가» ────────────────────────────────────────────────────────────
  perform set_config('role', 'none', true);
  select count(*), max(actor_user_id::text)::uuid, max(payload->>'title') into n, v_actor, v
    from public.notifications_queue where space_id = s1 and type = 'event_updated' and recipient_user_id = a;
  if n = 1 and v_actor = b and v = '상대가 고침' then passes := passes + 1; res := res || 'T9 수정 알림은 넣은 사람에게·누가=상대 ok | ';
  else fails := fails + 1; res := res || 'T9 FAIL(' || n || ',' || coalesce(v, 'null') || ') | '; end if;

  select count(*), max(actor_user_id::text)::uuid, max(payload->>'title') into n, v_actor, v
    from public.notifications_queue where space_id = s1 and type = 'event_deleted';
  if n = 1 and v_actor = b and v = '지울것' then passes := passes + 1; res := res || 'T10 삭제 알림 한 건·제목 있음 ok | ';
  else fails := fails + 1; res := res || 'T10 FAIL(' || n || ',' || coalesce(v, 'null') || ') | '; end if;

  -- 서버 작업(로그인 사용자 없음)이 지우면 알리지 않는다
  delete from public.notifications_queue where space_id = s1;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  update public.events set user_id = c where id = e_group;
  get diagnostics n = row_count;
  if n = 1 then passes := passes + 1; res := res || 'T11 서버는 주인 바꿈 ok | '; else fails := fails + 1; res := res || 'T11 FAIL | '; end if;

  -- ── 넣은 사람(a) ───────────────────────────────────────────────────────────
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  update public.events set title = '내가' where id in (e_shared, e_private);
  get diagnostics n = row_count;
  if n = 2 then passes := passes + 1; res := res || 'T12 넣은 사람 수정 ok | '; else fails := fails + 1; res := res || 'T12 FAIL(' || n || ') | '; end if;

  -- ── 연결을 끊으면 상대는 다시 못 고친다 ──────────────────────────────────────
  perform set_config('role', 'none', true);
  update public.spaces set couple_ended_at = now() where id = s1;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  update public.events set title = 'x' where id = e_shared;
  get diagnostics n = row_count;
  if n = 0 then passes := passes + 1; res := res || 'T13 끊긴 뒤 수정 막힘 ok | '; else fails := fails + 1; res := res || 'T13 FAIL | '; end if;
  delete from public.events where id = e_shared;
  get diagnostics n = row_count;
  if n = 0 then passes := passes + 1; res := res || 'T14 끊긴 뒤 삭제 막힘 ok | '; else fails := fails + 1; res := res || 'T14 FAIL | '; end if;

  perform set_config('role', 'none', true);
  delete from public.notifications_queue where space_id = s1;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  delete from public.events where id = e_shared;
  select count(*) into n from public.notifications_queue where space_id = s1;
  if n = 0 then passes := passes + 1; res := res || 'T15 서버 삭제는 알림 없음 ok | '; else fails := fails + 1; res := res || 'T15 FAIL(' || n || ') | '; end if;

  raise exception 'RLS_TEST_RESULT: PASS % / FAIL % :: %', passes, fails, res;
end;
$$;
