/**
 * Tab bar layout — defines the 5 main app tabs.
 *
 * 탭 순서(2.0 커플 앱, 12-20 LEAD): 홈 → 캘린더 → 질문 → 사진 → 마이
 * (이전: 캘린더 → 플래너 → 홈 → 스페이스 → 내정보)
 * (AI 전용 탭은 없다 — AI 는 홈과 캘린더 안에 들어가 있다)
 *
 * 2026-09-20 LEAD 지시로 **홈을 가운데로** 옮겼다(기존에는 홈이 맨 왼쪽이었다).
 * 🔴 이때 **초기 탭이 첫 번째 탭(캘린더)으로 바뀌는 함정**이 있다 —
 *    React Navigation 은 초기 라우트가 지정되지 않으면 **배열의 첫 번째**를 쓴다.
 *    그래서 아래 `unstable_settings.anchor` 로 홈(index)을 명시적으로 고정했다.
 *    **탭 순서를 또 바꾸더라도 그 설정은 지우지 말 것** — 지우면 앱이 캘린더로 열린다.
 *
 * 🔑 코드의 <Tabs.Screen> 순서가 곧 탭바 순서다(하단 탭바도, 데스크탑 사이드
 *    네비도 state.routes 순서를 그대로 따른다). 그래서 "보이는 순서 = 코드 순서"가
 *    유지되도록 숨긴 라우트(analytics)는 맨 아래로 내려 두었다.
 *
 * 2026-08-28 UX 단순화 (docs/plans/2026-08-28-ux-simplification.md):
 * 탭이 6개까지 늘어나 있었다(홈/캘린더/플래너/분석/스페이스/마이).
 * 처음에는 3개까지 줄였다가, LEAD 판단으로 **플래너·스페이스는 탭에 되돌렸다**
 * ("그래도 나와있는 게 나을 것 같은데"). 실사용 수치(할 일 1명·Space 2명)는
 * 낮지만 그건 지금 사용자의 이야기일 뿐이고, 진입성을 죽이면 앞으로도 낮게
 * 유지된다 — 실제로 외부 캘린더 연동이 메뉴에서 빠진 채 0건이었던 전례가 있다.
 * 남은 단순화는 **분석 탭 제거**(LEAD 결정)와 홈·일정 폼 쪽이다.
 * iOS HIG 권장 상한이 5개이므로 지금이 상한선이다 — 더 늘리려면 하나를 내려야 한다.
 *
 * 🔴 탭을 숨길 때 주의: `href: null` 은 하단 탭바에서만 자동으로 걸러진다.
 *    데스크탑 웹 사이드 네비(ResponsiveTabBar)는 state.routes 를 직접 순회하므로
 *    자체 필터가 필요하고, 그 판정 기준은 href 가 아니라 `tabBarItemStyle.display`
 *    다(expo-router 가 그렇게 변환한다). 탭을 숨겼으면 **모바일 폭과 데스크탑 폭
 *    양쪽에서** 확인할 것.
 */

import { Redirect, Tabs } from 'expo-router';
import { View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useResponsive } from '@/hooks/useResponsive';
import { ResponsiveTabBar, SIDE_NAV_WIDTH } from '@/components/common/ResponsiveTabBar';
import { componentHeight } from '@/constants/spacing';
import { BRAND_FONT } from '@/constants/fonts';
import { useBrandFontsReady } from '@/lib/brandFontsReady';
// 1.5.0: 탭을 고르는 순간 아이콘이 통 튄다(체크박스 완료와 같은 컴포넌트를 재사용)
import { PopOnActivate } from '@/components/motion/PopOnActivate';
import { markJustActivated } from '@/components/motion/activationRegistry';
// 2.0 커플 연결(단계 C): 커플이 없으면 시작 화면 · 받은 초대가 있으면 수락 화면 · 연결 순간 축하 장면
import { useCoupleGate } from '@/hooks/useCoupleGate';
import { JoinRequestSheet } from '@/components/couple/JoinRequestSheet';
import { StillTogetherSheet } from '@/components/couple/StillTogetherSheet';
import { ConnectedCelebration } from '@/components/couple/ConnectedCelebration';
import { CRAYON } from '@/constants/coupleTheme';

/**
 * 앱을 열었을 때 처음 보이는 탭을 **홈(index)** 으로 고정한다.
 *
 * 홈이 가운데(3번째)로 가면서 필요해진 설정이다. 초기 라우트를 지정하지 않으면
 * React Navigation 이 배열의 첫 번째(= 캘린더)를 초기 라우트로 잡기 때문이다.
 * expo-router 6 은 `anchor` 를 먼저 읽고, 없으면 `initialRouteName` 을 쓴다
 * (expo-router/build/getRoutesCore.js: anchor ?? initialRouteName ?? 기본값).
 *
 * 🔴 탭 배열을 다시 손대더라도 이 설정은 유지할 것.
 */
export const unstable_settings = {
  anchor: 'index',
};

export default function TabLayout() {
  const { t } = useTranslation();
  // Use the actual home-indicator inset so the tab bar always clears it.
  // The previous hardcoded `+ 20` on iOS was an approximation that left
  // child screens (NLInputBar, FAB) sitting too close to the home bar on
  // newer devices — sprint-32 user feedback "홈바에 딱 붙어있음".
  const insets = useSafeAreaInsets();
  // 브랜드 글꼴 준비 여부 — 탭 글자 글꼴을 준비 후에만 지정한다(lib/brandFontsReady)
  const brandFontsReady = useBrandFontsReady();
  // 웹 데스크탑(>=1024): 하단 탭바 → 좌측 사이드 네비 + 콘텐츠 우측 패딩. (2026-06-08 S1)
  const { isDesktop } = useResponsive();
  // 2.0 커플 연결 이동 규칙 — 판단 전에는 종이 바탕만(탭이 번쩍 보였다 넘어가는 것 방지)
  const coupleGate = useCoupleGate();

  if (coupleGate.redirect) return <Redirect href={coupleGate.redirect} />;
  if (coupleGate.waiting) return <View style={{ flex: 1, backgroundColor: CRAYON.paper }} />;

  return (
    <>
    <Tabs
      tabBar={(props) => <ResponsiveTabBar {...props} />}
      // 1.5.0: 탭을 누르는 순간 "방금 켜짐" 표시 → 이미 떠 있는 선택 아이콘이 통 튄다.
      // 탭바는 아이콘을 focused true/false 두 벌 겹쳐 두어 값 변화로는 감지할 수 없다(activationRegistry 참고).
      screenListeners={({ route }) => ({
        tabPress: () => markJustActivated(`tab:${route.name}`),
      })}
      screenOptions={{
        // 데스크탑 사이드 네비(absolute) 폭만큼 콘텐츠를 우측으로 밀어 가리지 않게.
        // 모바일/태블릿은 undefined → 기존 풀폭 콘텐츠 그대로(회귀 0).
        sceneStyle: isDesktop ? { paddingLeft: SIDE_NAV_WIDTH } : undefined,
        // 탭 화면은 모두 머리 부분을 자체로 그린다
        headerShown: false,
        // 2.0 LEAD 결정(12-21 «글자 넣기 — 시안대로»): 09-23 «아이콘만»을 되돌려 아이콘 아래 작은 글자.
        // 새 탭(질문=봉투·사진)은 아이콘만으로 뜻을 짐작하기 어렵다.
        // 🔴 굵기는 항상 normal + 글꼴 직접 지정 — 라이브러리 기본 굵기(500)가 남으면 iOS 에서 «캘…»처럼 잘렸다(09-23 build 190).
        //    글꼴 준비 전에는 지정하지 않는다(없는 글꼴로 잰 폭이 굳는다 — lib/brandFontsReady).
        tabBarShowLabel: true,
        tabBarLabelStyle: { fontSize: 11, fontWeight: 'normal', fontFamily: brandFontsReady ? BRAND_FONT.bodyBold : undefined },
        // 크레용 다이어리 탭 바(시안 couple-mock.html .tabbar): 종이 바탕 · 윗줄 없음 · 고른 탭 = 잉크, 나머지 = 잉크 보조
        tabBarActiveTintColor: CRAYON.ink,
        tabBarInactiveTintColor: CRAYON.inkSub,
        // Build-79 LEAD: NL input 탭 시 키보드 위에 tab bar 가 끼어있어
        // input 과 키보드 사이 ~83px 갭. 키보드 등장 시 tab bar hide.
        tabBarHideOnKeyboard: true,
        tabBarStyle: {
          height:        componentHeight.tabBar + insets.bottom,
          paddingBottom: insets.bottom,
          backgroundColor: CRAYON.paper,
          borderTopWidth: 0,
        },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: t('tabs.home'),
          // ADR-011 corrigendum (Sprint 29): React Navigation v7 정식 API
          // tabBarButtonTestID 사용. 기존 tabBarButton+Pressable 우회는 Android에서
          // ripple wrapper와 충돌해 testID 매핑 실패 (Maestro 01_login_dev FAIL).
          tabBarButtonTestID: 'tab-button-home',
          tabBarIcon: ({ color, focused }) => (
            <PopOnActivate active={focused} activationKey="tab:index">
              <Ionicons name="home-outline" size={22} color={color} />
            </PopOnActivate>
          ),
        }}
      />
      <Tabs.Screen
        name="calendar"
        options={{
          title: t('tabs.calendar'),
          tabBarButtonTestID: 'tab-button-calendar',
          tabBarIcon: ({ color, focused }) => (
            <PopOnActivate active={focused} activationKey="tab:calendar">
              <Ionicons name="calendar-outline" size={22} color={color} />
            </PopOnActivate>
          ),
        }}
      />
      <Tabs.Screen
        name="question"
        options={{
          title: t('tabs.question'),
          tabBarButtonTestID: 'tab-button-question',
          tabBarIcon: ({ color, focused }) => (
            <PopOnActivate active={focused} activationKey="tab:question">
              <Ionicons name="mail-outline" size={22} color={color} />
            </PopOnActivate>
          ),
        }}
      />
      <Tabs.Screen
        name="photos"
        options={{
          title: t('tabs.photos'),
          tabBarButtonTestID: 'tab-button-photos',
          tabBarIcon: ({ color, focused }) => (
            <PopOnActivate active={focused} activationKey="tab:photos">
              <Ionicons name="image-outline" size={22} color={color} />
            </PopOnActivate>
          ),
        }}
      />
      <Tabs.Screen
        name="my"
        options={{
          title: t('tabs.my'),
          // 2.0 마이는 화면 안에 손글씨 제목을 둔다(다른 커플 탭과 같음) — 머리글을 켜면 제목이 두 번 보인다
          headerShown: false,
          tabBarButtonTestID: 'tab-button-my',
          tabBarIcon: ({ color, focused }) => (
            <PopOnActivate active={focused} activationKey="tab:my">
              <Ionicons name="person-outline" size={22} color={color} />
            </PopOnActivate>
          ),
        }}
      />
      {/* 2.0 커플 앱(12-20 LEAD «탭 5개: 홈·캘린더·질문·사진·마이»): 플래너(할 일)는 캘린더 날짜 카드 안으로
          옮겨 화면 파일을 지웠다(12-21). 스페이스(그룹) 탭도 화면째 지웠다. */}
    </Tabs>
    {/* 연결되는 순간 홈 위에 2초 — 커플마다 한 번 */}
    <ConnectedCelebration />
    {/* 내 초대를 누가 수락했을 때 «○○님이 맞나요?» */}
    <JoinRequestSheet />
    {/* 30일 넘게 안 쓰다 돌아왔을 때 «아직 ○○님과 함께인가요?» */}
    <StillTogetherSheet />
    </>
  );
}
