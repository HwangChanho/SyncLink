-- ============================================================================
-- 107 — 상대 생일 (2026-12-30)
--
-- 연결 전에도 상대 생일을 넣어 둘 수 있다. 이름을 글자로 굳히면 연결 뒤 상대 휴대폰에서 «상대 생일»이
-- 반대 뜻으로 읽히므로, «넣은 사람의 상대 생일»이라는 표시만 두고 이름은 앱이 보는 사람에 맞춰 붙인다.
-- 옛 앱은 이 칸을 모르고 title 을 그대로 보인다.
-- 권한은 002 정책 그대로(읽기·넣기 = 구성원 · 지우기 = 넣은 사람). 연결될 때 표째로 옮겨지므로(097) 함께 따라간다.
-- 시험: supabase/tests/107_partner_birthday_test.sql
-- 되돌리기: alter table public.anniversaries drop column if exists partner_birthday;
-- ============================================================================
set local lock_timeout = '5s';

alter table public.anniversaries add column if not exists partner_birthday boolean not null default false;
comment on column public.anniversaries.partner_birthday is '넣은 사람(created_by)의 상대 생일인가. 참이면 새 앱은 title 대신 보는 사람에 맞춘 이름을 보인다.';
