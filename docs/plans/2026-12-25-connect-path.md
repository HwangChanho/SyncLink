# 연결까지 가는 길 고치기 (2026-12-25)

왜: 최근 60일 가입 9명 중 연결 1명. 혼자인 회원에게 «둘 다 답하면 편지가 열려요» 알림이 가고 있었고, 어디서 멈추는지 기록이 없었다.

| 바꾼 것 | 상태 |
|---|---|
| 재방문 알림: 상대 있음 / 혼자(가입 1~90일) / 헤어짐·확인 대기(안 보냄) | 커밋 618d348, 함수 배포함(실제 발송은 미확인) |
| 단계 기록: couple_start_view → invite_call → invite_open → invite_accept → couple_connected | 웹 공개, DB 에 남는 것 확인(couple_start_view 는 미확인) |
| 한국어 줄바꿈(웹 word-break, iOS hangul-word) | 웹 공개, 네 언어 320폭 넘침 0 |

- «혼자» 알림을 90일에서 끊는 까닭: 끊은 지 90일이면 공간 기록이 지워져 헤어진 회원과 구별되지 않는다. 이력을 따로 남기면 «90일 뒤 지운다»는 약속과 어긋난다. 대신 가입 90일이 넘은 혼자인 회원 17명은 알림을 더 받지 않는다.
- 단계 기록 보기: `select step, platform, count(distinct anon_id) from funnel_events where step like 'invite%' or step like 'couple_%' group by 1,2` — 시험 계정이 섞인다(12-25 웹 기록은 시험).
- iPhone 시뮬레이터(2.1.0 앱 + 지도만 뺀 개발 서버)에서 홈·마음 날씨·둘 중 하나·질문 줄바꿈 확인. Android 화면은 미확인.
- 배포 명령: `npx supabase functions deploy reactivation-push` (config.toml 이 verify_jwt=false 를 지킨다)
