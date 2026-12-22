# 우리하루 E2E (Maestro)

2.0(커플 앱) 화면을 iOS 시뮬레이터나 Android 가상 기기에서 한 바퀴 돈다(둘을 함께 켜지 않는다). 웹은 루트의 `web-test.mjs`.

## 준비

1. 시뮬레이터 **개발 빌드**를 설치한다(로그인 화면의 «개발자 로그인» 칸은 개발 빌드에만 있다).
2. Metro 를 띄운다: `EXPO_PUBLIC_APP_ENV=development EXPO_PUBLIC_DEV_LOGIN=1 npx expo start`
   (`EXPO_PUBLIC_DEV_LOGIN=1` 이 없으면 «개발자 로그인» 칸이 숨어 `01_login` 이 실패한다 — 12-22 부터 기본은 숨김)
3. 앱을 새로 설치한 상태에서 시작한다(로그인돼 있으면 `00_guest` 가 실패한다).

## 실행

```bash
npm run test:e2e                               # 전부, 순서대로
maestro test e2e/flows/02_draw.yaml            # 하나만(앞 흐름이 끝난 화면에서)
TEST_EMAIL=e2e-web-pro@synclink.test npm run test:e2e   # 다른 시험 계정
```

캡처는 `e2e/screenshots/` 에 남는다(git 에 안 올라감). 통과했더라도 캡처를 눈으로 본다.

| 흐름 | 보는 것 |
|---|---|
| `00_guest` | 로그인 없이 예시 화면 다섯 탭 |
| `01_login` | 시험 계정 로그인 → 둘의 홈 |
| `02_draw` | 그림 두 획 → 보내지 않고 닫기(확인 창) |
| `03_event` | 캘린더 → 일정 넣기 → 날짜 창 |
| `04_tabs` | 질문 · 사진 · 내 정보 |

개발 빌드는 **운영 DB** 에 붙는다. 흐름은 저장·보내기를 누르지 않는다.

## 알아 둘 것

- iOS 의 위치 권한 창은 Maestro 가 누르지 못한다 → `xcrun simctl privacy <기기> grant location-always io.synclink.app`
- `launchApp` 은 권한을 미리 모두 허용한다 → 권한 창 모양을 보려면 `permissions: { location: unset }` 을 준다.
- 좌표로 누를 때는 정수 % 만 쓴다.
- Android: `adb reverse tcp:8081 tcp:<Metro 포트>` 를 먼저 한다. 자판이 한글이면 이메일이 한글로 섞여 들어가 멈춘다
  → 글칸을 한 번 누르고 지구본으로 영문으로 바꾼 뒤 돌린다.
