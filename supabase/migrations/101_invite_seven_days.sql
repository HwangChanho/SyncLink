-- ============================================================================
-- 101 — 초대 링크 수명 24시간 → 7일 (2026-12-25 LEAD «권고대로»)
--
-- 왜: 상대를 기다리는 공간 6개 중 5개가 만료돼 있었다(12-25 운영 조회). 링크를 받고 하루 안에 설치하지 못하면 끊겼다.
-- 안전: 링크만으로는 연결되지 않는다 — 부른 사람이 «맞아요»를 눌러야 한다(096). 거절하면 코드가 바뀌는 것도 그대로다.
-- 바뀌는 것: 만료 시각 한 줄. 이미 만료된 코드는 살아나지 않고, 다음 «부르기»부터 7일이다.
--   거절 뒤 새로 만드는 코드의 24시간(097)은 그대로 둔다 — 그 코드도 보낼 때 이 함수가 7일로 늘린다.
-- 되돌리기: 아래 '7 days' 를 '24 hours' 로 바꿔 다시 만든다(본문은 096 과 같다).
-- ============================================================================

/**
 * 지금부터 7일 쓸 수 있는 초대 코드. 아직 안 만료됐으면 같은 코드를 늘리고(먼저 보낸 링크도 계속 된다),
 * 만료됐으면 새 코드로 바꾼다.
 * @returns 초대 코드
 * @raises no_waiting_couple — 상대를 기다리는 공간이 없다
 */
create or replace function public.issue_couple_invite()
returns text language plpgsql security definer set search_path = ''
as $$
declare
  v_uid  uuid := (select auth.uid());
  v_code text;
begin
  if v_uid is null then
    raise exception 'authentication required' using errcode = '42501';
  end if;
  update public.spaces s
  set invite_code = case when s.invite_code_expires_at < now() then public._new_invite_code() else s.invite_code end,
      invite_code_expires_at = now() + interval '7 days'
  where s.id = public._my_waiting_couple(v_uid)
  returning s.invite_code into v_code;
  if v_code is null then
    raise exception 'no_waiting_couple' using errcode = 'P0001';
  end if;
  return v_code;
end;
$$;
