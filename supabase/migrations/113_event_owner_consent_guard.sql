-- ============================================================================
-- 113 — 상대가 넣은 일정을 앱이 직접 고치거나 지우지 못하게 막는다 (2026-12-31)
--
-- 111 의 «묻고 답하기»를 건너뛰는 길(옛 앱·직접 호출)을 서버에서 닫는다.
-- 정책(088)을 지우지 않고 방아쇠로 막는 까닭: 정책이 막으면 오류 없이 0줄만 바뀌어 옛 앱이 «저장됐다»고 보인다.
--                                          방아쇠는 오류를 내어 «못 했다»고 보인다.
-- 서버 함수(111 수락·계정 합치기·탈퇴 때 함께 지우기)는 소유자 권한이라 지나간다(088 guard_event_owner 와 같은 방식).
-- 🔴 앱(OTA·웹)이 나간 뒤에 적용한다.
-- ============================================================================
set local lock_timeout = '5s';

create or replace function public.guard_event_consent()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') and old.user_id is distinct from (select auth.uid()) then
    raise exception 'event_needs_consent' using errcode = '42501';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end;
$$;
comment on function public.guard_event_consent() is '남이 넣은 일정은 111 의 요청·수락으로만 바뀐다(113).';

-- 이름 순서로 돈다 — events_before_delete_notify(알림)보다 먼저 막는다
drop trigger if exists events_a_consent on public.events;
create trigger events_a_consent before update or delete on public.events
  for each row execute function public.guard_event_consent();

-- 되돌리기: drop trigger if exists events_a_consent on public.events; drop function if exists public.guard_event_consent();
