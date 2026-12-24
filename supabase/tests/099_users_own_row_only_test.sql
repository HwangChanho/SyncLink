-- ============================================================================
-- 099 회원 정보 읽기 범위 시험 (2026-12-24)
-- 쓰는 법: 099 를 적용한 뒤 이 파일만 한 요청으로 보낸다. 끝 예외로 전부 되돌린다.
-- 등장인물: 지금 연결된 커플 한 쌍 — me(나) · other(상대). 줄 수만 세고 값은 내보내지 않는다.
-- ============================================================================
do $$
declare
  me uuid; other uuid; n int; res text := ''; fails int := 0;
begin
  select a.user_id, b.user_id into me, other
    from public.space_members a
    join public.space_members b on b.space_id = a.space_id and b.user_id <> a.user_id
    join public.spaces s on s.id = a.space_id
   where s.type = 'couple' and s.couple_ended_at is null limit 1;
  if me is null then raise exception 'RLS_TEST_RESULT: 준비 실패 — 연결된 커플 없음'; end if;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', me, 'role', 'authenticated')::text, true);

  -- T1 상대의 회원 줄은 보이지 않는다
  select count(*) into n from public.users where id = other;
  if n = 0 then res := res || 'T1 ok | '; else fails := fails + 1; res := res || 'T1 FAIL | '; end if;
  -- T2 조건 없이 읽어도 내 줄 하나뿐이다
  select count(*) into n from public.users;
  if n = 1 then res := res || 'T2 ok | '; else fails := fails + 1; res := res || 'T2 FAIL(' || n || ') | '; end if;
  -- T3 상대 이름·사진은 뷰로 보인다
  select count(*) into n from public.member_profiles where id = other;
  if n = 1 then res := res || 'T3 ok | '; else fails := fails + 1; res := res || 'T3 FAIL | '; end if;
  -- T4 내 줄은 고칠 수 있다
  update public.users set updated_at = updated_at where id = me;
  get diagnostics n = row_count;
  if n = 1 then res := res || 'T4 ok | '; else fails := fails + 1; res := res || 'T4 FAIL | '; end if;

  raise exception 'RLS_TEST_RESULT: 실패 % — %', fails, res;
end $$;
