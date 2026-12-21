-- 087: Pro 공유 판정(상대만) + 무료 커플 사진 100장 한도
--
-- 배경(LEAD 2026-12-21 «사진 한도 새로 만들기» · 무료 100장):
--   1. Pro 혜택 = 광고 없음 · AI 일정 입력 넉넉히 · 콕 찌르기 무제한 · 사진 넉넉히.
--      «한 명이 결제하면 둘 다» — 광고·AI 한도도 상대 Pro 를 같이 본다.
--   2. 무료 커플은 둘이 합쳐 사진 100장까지. 한도가 차면 새 사진만 막는다
--      (이미 올린 사진은 Pro 가 끝나도 지우지 않는다).
--
-- 함수 두 개:
--   - couple_partner_is_pro(): 호출자의 «끊기지 않은 커플 상대»가 Pro 인가(본인은 보지 않는다).
--     앱이 «도윤님 덕분에 Pro» 를 보이고, 내 구독과 상대 구독을 구분하는 데 쓴다.
--     (본인 포함 판정은 083 couple_effective_plan — 서버 AI 한도·콕 찌르기가 쓴다)
--   - enforce_couple_photo_limit(): couple_photos insert 직전 트리거.
--
-- 되돌리기:
--   drop trigger if exists couple_photos_limit on public.couple_photos;
--   drop function if exists public.enforce_couple_photo_limit();
--   drop function if exists public.couple_partner_is_pro();

-- 1) 상대가 Pro 인가 ----------------------------------------------------------
create or replace function public.couple_partner_is_pro()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.space_members me
    join public.spaces s           on s.id = me.space_id and s.type = 'couple' and s.couple_ended_at is null
    join public.space_members them on them.space_id = me.space_id and them.user_id <> me.user_id
    join public.users u            on u.id = them.user_id and u.subscription_plan = 'pro'
    where me.user_id = (select auth.uid())
  );
$$;
comment on function public.couple_partner_is_pro() is '내 커플 상대(연결 중)가 Pro 인가 — 본인 구독은 보지 않는다. 2.0 Pro 공유(087).';
revoke execute on function public.couple_partner_is_pro() from public, anon;
grant  execute on function public.couple_partner_is_pro() to authenticated;

-- 2) 무료 커플 사진 100장 -----------------------------------------------------
create or replace function public.enforce_couple_photo_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- 앱의 COUPLE_PHOTO_FREE_LIMIT(src/services/couplePhotoService.ts)와 같은 값이어야 한다
  v_limit constant int := 100;
  v_count int;
begin
  -- 둘 중 한 명이라도 Pro 면 제한 없음(RLS 가 끊긴 커플의 insert 는 이미 막는다)
  if exists (
    select 1
    from public.space_members m
    join public.users u on u.id = m.user_id and u.subscription_plan = 'pro'
    where m.space_id = new.space_id
  ) then
    return new;
  end if;

  -- 같은 공간의 동시 올리기를 줄 세워 100장을 정확히 지킨다(공간별 잠금, 트랜잭션 끝에 풀림)
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(new.space_id::text, 87));

  select count(*) into v_count from public.couple_photos p where p.space_id = new.space_id;
  if v_count >= v_limit then
    raise exception 'couple_photo_limit' using errcode = 'P0001', hint = 'free couples can keep 100 photos';
  end if;
  return new;
end;
$$;
comment on function public.enforce_couple_photo_limit() is '무료 커플 사진 100장 한도(둘 합산) — 087. 앱은 «couple_photo_limit» 메시지로 알아본다.';
revoke execute on function public.enforce_couple_photo_limit() from public, anon, authenticated;

drop trigger if exists couple_photos_limit on public.couple_photos;
create trigger couple_photos_limit
  before insert on public.couple_photos
  for each row execute function public.enforce_couple_photo_limit();
