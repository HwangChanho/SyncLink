-- ============================================================================
-- 110 — 디데이: 매달 반복·그림·알림 때, 그리고 고치기 (2026-12-30)
--
-- 지금까지는 고치기 규칙이 없어 앱이 «새로 넣고 옛것 지우기»를 했다. 번호가 바뀌어 홈에 고정한 디데이가 풀리므로
-- 넣은 사람이 제자리에서 고치게 한다. 공간·넣은 사람은 칸 권한으로 막아 못 바꾼다.
-- 시험: supabase/tests/110_dday_test.sql
-- 되돌리기:
--   drop policy if exists anniversaries_update_creator on public.anniversaries;
--   grant update on public.anniversaries to authenticated;
--   alter table public.anniversaries drop column if exists repeat_monthly, drop column if exists icon, drop column if exists remind_days;
-- ============================================================================
set local lock_timeout = '5s';

alter table public.anniversaries
  add column if not exists repeat_monthly boolean not null default false,
  add column if not exists icon text not null default 'heart',
  add column if not exists remind_days smallint[] not null default '{0,7}';

alter table public.anniversaries drop constraint if exists anniversaries_repeat_one;
alter table public.anniversaries add constraint anniversaries_repeat_one check (not (repeat_yearly and repeat_monthly));
alter table public.anniversaries drop constraint if exists anniversaries_icon_name;
alter table public.anniversaries add constraint anniversaries_icon_name check (icon ~ '^[a-z-]{1,24}$');
alter table public.anniversaries drop constraint if exists anniversaries_remind_days;
alter table public.anniversaries add constraint anniversaries_remind_days
  check (remind_days <@ '{0,1,3,7}'::smallint[] and cardinality(remind_days) <= 4);

comment on column public.anniversaries.repeat_monthly is '매달 반복(repeat_yearly 와 함께 참일 수 없다). 옛 앱은 한 번뿐인 날로 본다.';
comment on column public.anniversaries.icon is '그림 이름(앱 constants/ddayIcons). 모르는 이름이면 앱이 하트를 그린다.';
comment on column public.anniversaries.remind_days is '며칠 전에 알릴까(0 = 당일). 빈 배열 = 안 알림. 예약은 각자의 휴대폰이 한다.';

-- 전에 넣은 상대 생일은 앱이 새로 넣을 때와 같은 그림으로
update public.anniversaries set icon = 'gift' where partner_birthday and icon = 'heart';

-- 고치기 — 넣은 사람이, 아직 그 공간에 있을 때만
revoke update on public.anniversaries from anon, authenticated;
grant update (title, date, repeat_yearly, repeat_monthly, partner_birthday, icon, remind_days) on public.anniversaries to authenticated;
drop policy if exists anniversaries_update_creator on public.anniversaries;
create policy anniversaries_update_creator on public.anniversaries for update to authenticated
  using (created_by = (select auth.uid())
         and exists (select 1 from public.space_members m where m.space_id = anniversaries.space_id and m.user_id = (select auth.uid())))
  with check (created_by = (select auth.uid()));
