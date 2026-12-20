-- ════════════════════════════════════════════════════════════════════════════
-- 086 커플 공유 할 일 — 상대도 «완료»만 바꿀 수 있게(2.0 · LEAD 12-21 «둘 다 체크 가능»)
--
-- 배경: todos 의 UPDATE 정책은 만든 사람만(todos_update_own). 둘의 캘린더에서 «영화 예매하기»처럼
--       둘 중 누가 해도 되는 일을 상대가 끝낼 수 없었다.
-- 방법: 표 정책은 그대로 두고(제목·날짜·삭제는 여전히 만든 사람만), 완료 칸만 바꾸는 함수 하나를 연다.
--       함수 안에서 «만든 사람» 또는 «그 할 일이 공유된 연결 중 커플 공간의 구성원»만 통과시킨다.
--       노트(content_type='note')는 상대가 바꿀 수 없다.
-- 되돌리기: 맨 아래 주석.
-- ════════════════════════════════════════════════════════════════════════════

create or replace function public.set_couple_todo_completed(p_todo uuid, p_completed boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_space uuid;
  v_type  text;
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;

  select t.user_id, t.space_id, t.content_type
    into v_owner, v_space, v_type
    from public.todos t
   where t.id = p_todo;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  -- 만든 사람이 아니면: 할 일(노트 아님)이고, 연결 중인 커플 공간에 공유돼 있고, 내가 그 커플이어야 한다
  if v_owner is distinct from (select auth.uid()) then
    if v_type <> 'todo' or v_space is null or not public.is_active_couple_member(v_space) then
      raise exception 'forbidden' using errcode = '42501';
    end if;
  end if;

  update public.todos
     set is_completed = p_completed,
         completed_at = case when p_completed then now() else null end
   where id = p_todo;
end;
$$;

comment on function public.set_couple_todo_completed(uuid, boolean)
  is '할 일 완료/되돌리기 — 만든 사람 또는 연결 중 커플 공간 구성원(공유된 할 일만). 완료 칸만 바꾼다(086 · 12-21).';

revoke execute on function public.set_couple_todo_completed(uuid, boolean) from public, anon;
grant  execute on function public.set_couple_todo_completed(uuid, boolean) to authenticated;

-- ── 되돌리기 ──────────────────────────────────────────────────────────────────
-- drop function if exists public.set_couple_todo_completed(uuid, boolean);
