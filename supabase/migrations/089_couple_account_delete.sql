-- ============================================================================
-- 089 탈퇴할 때 남은 사람의 커플 기록 지키기 (2026-12-21 LEAD 결정)
--
-- 왜: 커플 공간을 만든 사람이 탈퇴하면 spaces 행이 지워지고, 딸린 기록이 CASCADE 로 모두 사라져
--     남은 사람이 올린 사진·답까지 없어졌다.
-- 결정: 떠난 사람 것만 바로 지우고, 남은 사람 것은 연결 끊기와 같은 규칙(90일 보관)으로 둔다.
-- 무엇을: 탈퇴 직전에 부르는 서버 함수 하나. 기존 자료를 바꾸거나 지우지 않는다(추가만).
-- ============================================================================

/**
 * 탈퇴할 사람의 커플 공간을 «끊긴 상태»로 바꾸고, 그 사람이 만든 공간은 남은 사람에게 넘긴다.
 * 둘 중 한 명만 있는 공간은 건드리지 않는다 — 탈퇴 함수가 공간째 지운다.
 *
 * @param p_user - 탈퇴할 사람
 * @returns 그 사람이 올린 사진·그림의 couple-media 경로. 행이 지워지면 알 수 없으므로 여기서 먼저 돌려준다.
 * 주의: 여러 번 불러도 결과가 같다(이미 끊긴 시각은 그대로 둔다). delete-account 함수만 부른다.
 */
create or replace function public.leave_couples_for_account_delete(p_user uuid)
returns setof text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_space   record;
  v_partner uuid;
begin
  for v_space in
    select s.id, s.created_by
    from public.spaces s
    where s.type = 'couple'
      and (s.created_by = p_user
           or exists (select 1 from public.space_members m where m.space_id = s.id and m.user_id = p_user))
    for update of s
  loop
    select m.user_id into v_partner
    from public.space_members m
    where m.space_id = v_space.id and m.user_id <> p_user
    order by m.joined_at
    limit 1;
    continue when v_partner is null;

    update public.spaces s
    set couple_ended_at = coalesce(s.couple_ended_at, now()),
        created_by      = v_partner
    where s.id = v_space.id;

    update public.space_members m
    set role = 'owner'
    where m.space_id = v_space.id and m.user_id = v_partner;
  end loop;

  return query
    select p.storage_path from public.couple_photos p where p.uploaded_by = p_user
    union
    select d.image_path from public.couple_drawings d where d.sender_id = p_user and d.image_path is not null;
end;
$$;

revoke all on function public.leave_couples_for_account_delete(uuid) from public, anon, authenticated;
grant execute on function public.leave_couples_for_account_delete(uuid) to service_role;

-- ── 되돌리기 ──────────────────────────────────────────────────────────────────
-- drop function if exists public.leave_couples_for_account_delete(uuid);
