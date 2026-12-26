-- 104 편지 시험 (2026-12-26) — 104 본문 뒤에 붙여 한 요청으로 보낸다. 끝에서 예외로 전부 되돌린다.
do $$
declare
  a uuid; b uuid; c uuid; ids uuid[]; s1 uuid; solo uuid; r record; n int; v text; lid uuid; j jsonb;
  res text := ''; fails int := 0; passes int := 0;
  tomorrow date := (now() at time zone 'Asia/Seoul')::date + 1;
  at_ timestamptz := ((now() at time zone 'Asia/Seoul')::date + 1)::timestamp at time zone 'Asia/Seoul';
begin
  select array_agg(id) into ids from (
    select u.id from public.users u
    where not u.is_admin and not exists (select 1 from public.space_members m join public.spaces s on s.id = m.space_id
                                         where m.user_id = u.id and s.type = 'couple')
    order by u.created_at limit 3) x;
  if coalesce(array_length(ids, 1), 0) < 3 then raise exception 'RLS_TEST_RESULT: 준비 실패 — 사용자 3명 부족'; end if;
  a := ids[1]; b := ids[2]; c := ids[3];
  insert into public.spaces (name, type, invite_code, created_by) values ('시험1', 'couple', upper(substr(md5(random()::text), 1, 6)), a) returning id into s1;
  insert into public.space_members (space_id, user_id, role, color) values (s1, a, 'owner', '#EE8577'), (s1, b, 'member', '#93C1E0');
  insert into public.spaces (name, type, invite_code, created_by) values ('혼자', 'couple', upper(substr(md5(random()::text), 1, 6)), c) returning id into solo;
  insert into public.space_members (space_id, user_id, role, color) values (solo, c, 'owner', '#EE8577');
  perform set_config('role', 'authenticated', true);

  -- a 가 봉한 편지(내일)와 바로 열리는 편지(오늘)를 보낸다
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.send_couple_letter(s1, E'  내일의 글\n ', tomorrow, at_);
  perform public.send_couple_letter(s1, '오늘의 글', tomorrow - 1, at_ - interval '1 day');
  select count(*) into n from public.couple_letters_list(s1) l where l.mine and l.body in ('내일의 글', '오늘의 글');
  if n = 2 then passes := passes + 1; res := res || 'T1 보냄·내 글 보임 ok | '; else fails := fails + 1; res := res || 'T1 FAIL ' || n || ' | '; end if;

  -- b 는 글을 못 본다. 봉한 것은 열리지 않고 오늘 것은 열린다
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.couple_letters_list(s1) l where not l.mine and l.body is null;
  if n = 2 then passes := passes + 1; res := res || 'T2 상대 글 가림 ok | '; else fails := fails + 1; res := res || 'T2 FAIL ' || n || ' | '; end if;
  select l.id into lid from public.couple_letters_list(s1) l where l.open_on = tomorrow;
  if public.open_couple_letter(lid) is null and not exists (select 1 from public.couple_letters_list(s1) l where l.id = lid and l.opened_at is not null)
    then passes := passes + 1; res := res || 'T3 봉한 편지 못 엶 ok | '; else fails := fails + 1; res := res || 'T3 FAIL | '; end if;
  j := public.couple_archive(s1) -> 'letters';
  if jsonb_array_length(j) = 1 and j -> 0 ->> 'body' = '오늘의 글'
    then passes := passes + 1; res := res || 'T4 내보내기로도 못 엶 ok | '; else fails := fails + 1; res := res || 'T4 FAIL ' || j::text || ' | '; end if;
  perform public.delete_couple_letter(lid);
  if exists (select 1 from public.couple_letters_list(s1) l where l.id = lid)
    then passes := passes + 1; res := res || 'T5 남의 편지 못 지움 ok | '; else fails := fails + 1; res := res || 'T5 FAIL | '; end if;
  select l.id into lid from public.couple_letters_list(s1) l where l.open_on = tomorrow - 1;
  -- 여는 것과 읽는 것은 문장을 나눈다(한 문장 안에서는 바뀐 줄이 안 보인다)
  v := public.open_couple_letter(lid);
  if v = '오늘의 글' and (select l.body from public.couple_letters_list(s1) l where l.id = lid) = '오늘의 글'
    then passes := passes + 1; res := res || 'T6 열림 ok | '; else fails := fails + 1; res := res || 'T6 FAIL | '; end if;

  -- 표 바로 읽기 · 남 · 알림 함수 거절
  begin perform 1 from public.couple_letters; fails := fails + 1; res := res || 'T7 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T7 표 읽기 거절 ok | '; end;
  begin perform public.notify_opened_letters(); fails := fails + 1; res := res || 'T8 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T8 알림 함수 거절 ok | '; end;
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  begin perform public.couple_letters_list(s1); fails := fails + 1; res := res || 'T9 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T9 남은 못 봄 ok | '; end;
  if public.open_couple_letter(lid) is null then passes := passes + 1; res := res || 'T10 남은 못 엶 ok | '; else fails := fails + 1; res := res || 'T10 FAIL | '; end if;

  -- 틀린 날짜 · 빈 글
  begin perform public.send_couple_letter(solo, '글', tomorrow + 3, at_); fails := fails + 1; res := res || 'T11 FAIL | ';
  exception when raise_exception then passes := passes + 1; res := res || 'T11 날짜·시각 어긋남 거절 ok | '; end;
  begin perform public.send_couple_letter(solo, E' \n', tomorrow, at_); fails := fails + 1; res := res || 'T12 FAIL | ';
  exception when check_violation then passes := passes + 1; res := res || 'T12 빈 글 거절 ok | '; end;

  -- 혼자 쓴 편지: 알림 없이 저장, 공간을 합치면 따라간다. 하루 20통
  for i in 1..20 loop perform public.send_couple_letter(solo, '먼저 쓴 글', tomorrow, at_); end loop;
  begin perform public.send_couple_letter(solo, '글', tomorrow, at_); fails := fails + 1; res := res || 'T13 FAIL | ';
  exception when raise_exception then passes := passes + 1; res := res || 'T13 하루 20통 ok | '; end;
  perform set_config('role', 'none', true);
  if not exists (select 1 from public.notifications_queue where space_id = solo)
    then passes := passes + 1; res := res || 'T14 혼자면 알림 없음 ok | '; else fails := fails + 1; res := res || 'T14 FAIL | '; end if;
  perform public._move_couple_records(solo, s1);
  select count(*) into n from public.couple_letters where space_id = s1 and sender_id = c;
  if n = 20 then passes := passes + 1; res := res || 'T15 합치면 따라감 ok | '; else fails := fails + 1; res := res || 'T15 FAIL ' || n || ' | '; end if;
  delete from public.couple_letters where sender_id = c;

  -- 보낼 때 알림: 봉한 것은 날짜가 있고 오늘 것은 없다
  select count(*) filter (where payload ? 'open_on') as sealed, count(*) as total into r
    from public.notifications_queue where space_id = s1 and type = 'couple_letter' and recipient_user_id = b;
  if r.sealed = 1 and r.total = 2 then passes := passes + 1; res := res || 'T16 보낸 알림 ok | '; else fails := fails + 1; res := res || 'T16 FAIL ' || r::text || ' | '; end if;

  -- 열리는 날 알림: 8시간엔 없음 → 10시간엔 하나 → 다시 불러도 0
  update public.couple_letters set open_at = now() - interval '8 hours' where space_id = s1 and opened_at is null;
  n := public.notify_opened_letters();
  update public.couple_letters set open_at = now() - interval '10 hours' where space_id = s1 and opened_at is null;
  v := n || '/' || public.notify_opened_letters() || '/' || public.notify_opened_letters();
  if v = '0/1/0' then passes := passes + 1; res := res || 'T17 열린 날 알림 한 번 ok | '; else fails := fails + 1; res := res || 'T17 FAIL ' || v || ' | '; end if;

  -- 끊긴 뒤
  update public.spaces set couple_ended_at = now() where id = s1;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin perform public.couple_letters_list(s1); fails := fails + 1; res := res || 'T18 FAIL | ';
  exception when insufficient_privilege then passes := passes + 1; res := res || 'T18 끊긴 뒤 거절 ok | '; end;
  if jsonb_array_length(public.couple_archive(s1) -> 'letters') = 2
    then passes := passes + 1; res := res || 'T19 끊긴 뒤 내보내기 ok | '; else fails := fails + 1; res := res || 'T19 FAIL | '; end if;
  -- 끊은 뒤에야 열릴 날이 된 상대 편지는 내보내기에도 안 나온다
  perform set_config('role', 'none', true);
  update public.spaces set couple_ended_at = now() - interval '2 days' where id = s1;
  perform set_config('role', 'authenticated', true);
  if jsonb_array_length(public.couple_archive(s1) -> 'letters') = 0
    then passes := passes + 1; res := res || 'T20 끊은 뒤 열릴 편지 가림 ok | '; else fails := fails + 1; res := res || 'T20 FAIL | '; end if;
  -- 보내고 지우기를 되풀이해도 하루 20번
  perform set_config('role', 'none', true);
  update public.spaces set couple_ended_at = null where id = s1;
  delete from public.couple_letters where space_id = s1;
  perform set_config('role', 'authenticated', true);
  n := 0;
  begin
    for i in 1..25 loop
      perform public.send_couple_letter(s1, '글', tomorrow, at_);
      n := n + 1;
      perform public.delete_couple_letter(l.id) from public.couple_letters_list(s1) l where l.mine;
    end loop;
    fails := fails + 1; res := res || 'T21 FAIL | ';
  exception when raise_exception then passes := passes + 1; res := res || 'T21 지워도 하루 상한 ok | '; end;

  raise exception 'RLS_TEST_RESULT: 통과 % 실패 % — %', passes, fails, res;
end $$;
