-- ════════════════════════════════════════════════════════════════════════════
-- 108 커플 공유 할 일 — 둘 다 고치고(제목·날짜) 지울 수 있게(12-30)
--
-- 배경: 할 일은 화면에서 완료만 되고 고치기·지우기가 없었다. 일정은 이미 둘 다 고치고 지운다(088).
-- 방법: 표 정책(만든 사람만)은 그대로 두고, 086 과 같은 확인을 거치는 함수 두 개를 연다.
--       만든 사람 또는 «그 할 일이 공유된 연결 중 커플 공간의 구성원»만. 상대의 노트는 안 된다.
-- 되돌리기: 맨 아래 주석.
-- ════════════════════════════════════════════════════════════════════════════

create or replace function public.can_edit_couple_todo(p_todo uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.todos t
    where t.id = p_todo
      and (
        t.user_id = (select auth.uid())
        or (t.content_type = 'todo' and t.space_id is not null and public.is_active_couple_member(t.space_id))
      )
  );
$$;
comment on function public.can_edit_couple_todo(uuid)
  is '이 할 일을 내가 고칠 수 있나 — 만든 사람 또는 연결 중 커플에 공유된 할 일(108).';
revoke execute on function public.can_edit_couple_todo(uuid) from public, anon;
grant  execute on function public.can_edit_couple_todo(uuid) to authenticated;

create or replace function public.edit_couple_todo(p_todo uuid, p_title text, p_due_date date, p_due_at timestamptz)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.can_edit_couple_todo(p_todo) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_title, ''))) not between 1 and 200 then
    raise exception 'bad_title' using errcode = '22023';
  end if;
  update public.todos
     set title = btrim(p_title), due_date = p_due_date, due_at = p_due_at
   where id = p_todo;
end;
$$;
comment on function public.edit_couple_todo(uuid, text, date, timestamptz)
  is '할 일의 제목·날짜 고치기 — 만든 사람 또는 연결 중 상대(108).';
revoke execute on function public.edit_couple_todo(uuid, text, date, timestamptz) from public, anon;
grant  execute on function public.edit_couple_todo(uuid, text, date, timestamptz) to authenticated;

create or replace function public.delete_couple_todo(p_todo uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.can_edit_couple_todo(p_todo) then
    -- 상대가 먼저 지웠으면 이미 바라던 상태다
    if not exists (select 1 from public.todos where id = p_todo) then return; end if;
    raise exception 'forbidden' using errcode = '42501';
  end if;
  delete from public.todos where id = p_todo;
end;
$$;
comment on function public.delete_couple_todo(uuid)
  is '할 일 지우기 — 만든 사람 또는 연결 중 상대(108).';
revoke execute on function public.delete_couple_todo(uuid) from public, anon;
grant  execute on function public.delete_couple_todo(uuid) to authenticated;

-- ── 되돌리기 ──────────────────────────────────────────────────────────────────
-- drop function if exists public.delete_couple_todo(uuid);
-- drop function if exists public.edit_couple_todo(uuid, text, date, timestamptz);
-- drop function if exists public.can_edit_couple_todo(uuid);
