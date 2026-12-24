-- ============================================================================
-- 098 커플 공간 구성원은 서버 함수로만 늘어난다 (2026-12-24, LEAD 승인)
--
-- 앱이 직접 넣을 수 있는 줄은 «방금 만든 내 커플 공간의 내 자리(owner)» 하나뿐이다(space/crud.ts createSpace).
-- 상대의 자리는 수락·확인 함수(accept_couple_invite·answer_couple_join, security definer)가 넣는다.
-- 그룹 공간은 전과 같다. 시험: supabase/tests/098_couple_member_insert_guard_test.sql
-- ============================================================================
set local lock_timeout = '5s';

/**
 * 커플 공간인가. 넣으려는 사람은 아직 구성원이 아니라 spaces 를 읽지 못하므로(RLS) 정의자 권한으로 본다.
 * @param p_space 공간 id  @returns 커플이면 true, 아니거나 없으면 false
 */
create or replace function public._is_couple_space(p_space uuid)
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.spaces s where s.id = p_space and s.type = 'couple') $$;

-- 아래 트리거는 부른 사람 권한으로 돌아 회원에게 실행 권한이 있어야 한다
revoke all on function public._is_couple_space(uuid) from public, anon;
grant execute on function public._is_couple_space(uuid) to authenticated, service_role;

-- 077 의 함수에 «커플 공간의 member 직접 추가» 거절만 더했다(나머지 문장은 그대로)
create or replace function public.guard_space_member_changes()
returns trigger
language plpgsql
set search_path to 'public'
as $function$
begin
  -- 클라이언트 역할이 아니면 검사하지 않는다(서버 함수·관리 작업).
  if current_user not in ('authenticated', 'anon') then
    return NEW;
  end if;

  if TG_OP = 'INSERT' then
    -- 가입 행은 member 만. owner 는 «생성 직후 생성자 본인» 한 경우만 허용(space/crud.ts createSpace).
    if NEW.role is distinct from 'member'
       and not (
         NEW.role = 'owner'
         and NEW.user_id = auth.uid()
         and public.can_claim_space_owner(NEW.space_id)
       ) then
      raise exception 'space_members.role must be member on join'
        using errcode = '42501';
    end if;
    -- 커플 공간의 상대 자리는 서버 함수만 넣는다.
    if NEW.role = 'member' and public._is_couple_space(NEW.space_id) then
      raise exception 'couple_member_insert_protected'
        using errcode = '42501';
    end if;
    return NEW;
  end if;

  -- UPDATE: 멤버십을 다른 Space·다른 사용자로 옮길 수 없다.
  if NEW.space_id is distinct from OLD.space_id
     or NEW.user_id is distinct from OLD.user_id then
    raise exception 'space_members.space_id/user_id cannot be changed'
      using errcode = '42501';
  end if;

  -- role 변경은 그 Space 의 현재 owner 만(위임·강등 흐름은 owner 가 호출한다).
  if NEW.role is distinct from OLD.role
     and not public.is_space_owner(auth.uid(), OLD.space_id) then
    raise exception 'only the space owner can change member roles'
      using errcode = '42501';
  end if;

  return NEW;
end;
$function$;
