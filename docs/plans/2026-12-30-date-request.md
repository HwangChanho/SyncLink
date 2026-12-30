# 약속 잡기 (2026-12-30)

LEAD: «약속잡기 기능만들어 상대가 특정 날짜 선택해서 요청보내면 반대가 수락 또는 불가 사유도 적을수 있게하고»

## 흐름
1. 캘린더에서 날을 고르고 «+ 약속» → 무엇을 · 날짜(기본 하루 종일, 끄면 시각) → 보내기
2. 상대: 알림 + 홈·캘린더 맨 위 카드 → «좋아요» 또는 «안 돼요»(이유는 적어도 되고 안 적어도 된다)
3. 좋아요 = 서버가 둘의 일정을 한 번에 만든다(넣은 사람 = 요청한 사람)
4. 요청한 사람: 알림 + 카드로 결과·이유를 본다. 거절이면 «다른 날로 다시 묻기». 답이 오기 전에는 거둘 수 있다

## 정한 것(Claude 판정)
- 알림에 거절 이유를 싣지 않는다(잠금화면에 보인다) — «눌러서 이유 보기»
- 지난 요청은 저절로 안 보인다. 확인한 결과는 지운다. 하루 20건
- 혼자인 공간에서는 «+ 약속»을 숨긴다 → 공간 합치기에 옮길 것이 없다. 수락한 것은 일정이라 내보내기에 이미 들어간다

## 바뀌는 것
- supabase/functions/dispatch-notifications(문구) → 배포 먼저 · migrations/109_couple_date_requests.sql · tests/109
- src/lib/datePlan.ts · services/datePlanService.ts · hooks/useDatePlans.ts · components/couple/plan/{PlanAskSheet,PlanCards,PlanSheet}.tsx
- CoupleHome(View) · CoupleCalendar(View) · DayCard · _layout(알림 누름) · locales 4

## 시험
DB 109 시험(되돌림) → 단위 → 두 시험 계정 웹(보내기·좋아요·안 돼요+이유·거두기·다시 묻기) → 폭 6종 → 다른 눈 검사 → 웹·OTA 2.2.2

## 만든 뒤 바뀐 것 (12-30)
- 알림: 수락하면 **서버가** 두 사람 각자의 기본 알림(`users.default_reminder_minutes`)을 `event_reminders` 에 넣는다. 기기 예약은 앱이 맞춘다(수락한 순간 · 답을 받은 순간 · 앱이 앞으로 올 때).
- 하루 종일 약속은 시각이 아니라 `day` 로 보여 준다 — 시간대가 다른 상대에게 하루 어긋나 보이지 않게.
