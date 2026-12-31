/**
 * Root layout — Expo Router entry point.
 * Handles auth-based routing and session hydration.
 * Also handles deep links for Space invite codes: synclink://join/{code}
 *
 * TASK-403: Initializes push notifications after authentication.
 * Wires notification tap handler for in-app routing.
 *
 * TASK-602: Checks first-launch onboarding flag in AsyncStorage.
 * If @synclink/onboarding_done is absent, shows /onboarding before /auth/login.
 */

import '@/lib/i18n'; // initialize i18n before any component renders (synchronous default locale)
import { initSentry } from '@/lib/sentry';
import { LogBox } from 'react-native';
import { Fragment, useEffect, useRef, useState } from 'react';
import { AppState, AppStateStatus, Keyboard, Platform, View, StyleSheet, TouchableOpacity, useWindowDimensions } from 'react-native';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import * as Linking from 'expo-linking';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/stores/authStore';
import { onAuthStateChange, getUserProfile } from '@/services/authService';
import i18n, { initI18n } from '@/lib/i18n';
import {
  initializeNotifications,
  setupNotificationHandlers,
  takeLaunchNotification,
  type LocalNotification,
} from '@/services/notificationService';
import { initializePurchases, checkProStatus } from '@/services/purchaseService';
import { supabase } from '@/lib/supabase';
import { useSubscriptionStore } from '@/stores/subscriptionStore';
// 로그아웃/탈퇴 시 로컬 데이터 캐시를 비우기 위해 데이터 스토어를 참조한다.
import { useEventStore } from '@/stores/eventStore';
import { useCoupleStore } from '@/stores/coupleStore';
import { useTodoStore } from '@/stores/todoStore';
import { usePlanSignalStore } from '@/stores/planSignalStore';
import { useAppLockStore } from '@/stores/appLockStore';
import { authenticate, isBiometricAvailable } from '@/services/appLockService';
import { clearPin, verifyPin } from '@/services/pinLockService';
import { FullWindowOverlay } from 'react-native-screens';
import { useIdleLogout } from '@/hooks/useIdleLogout';
import { restoreLocation } from '@/lib/locationShare';
import { useRouteBreadcrumb } from '@/hooks/useRouteBreadcrumb';
import { useWebPush } from '@/hooks/useWebPush';
import { useWidgetSync } from '@/hooks/useWidgetSync';
// 2.0: 서버 알림(콕 찌르기) 언어 = 앱 언어
import { usePushLocaleSync } from '@/hooks/usePushLocaleSync';
import { useMilestoneReminders } from '@/hooks/useMilestoneReminders';
import { clearMilestoneReminders } from '@/services/milestoneReminderService';
import { useReminderSync } from '@/hooks/useReminderSync';
import { useBootSnapshot } from '@/hooks/useBootSnapshot';
import { clearBootSnapshot } from '@/lib/bootSnapshot';
import { PinPad } from '@/components/common/PinPad';
import { OfflineBanner } from '@/components/common/OfflineBanner';
import { GroupGoodbye } from '@/components/couple/GroupGoodbye';
import { GuideGate } from '@/components/couple/guide/GuideGate';
import { OtaAutoUpdater } from '@/components/common/OtaAutoUpdater';
import { UpdateWall } from '@/components/common/UpdateWall';
import { mustUpdateApp } from '@/services/appVersionService';
import { LoginPromptSheet } from '@/components/common/LoginPromptSheet';
import { MyNameSheet } from '@/components/couple/MyNameSheet';
import { WaitOverlay } from '@/components/couple/WaitOverlay';
import { useLoginPromptStore } from '@/stores/loginPromptStore';
import { AppSplash } from '@/components/common/AppSplash';
import { LoveLetter } from '@/components/couple/CoupleArt';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { BootConnectionNotice } from '@/components/common/BootConnectionNotice';
import { useBootConnectionNotice } from '@/hooks/useBootConnectionNotice';
import { reloadApp } from '@/services/appReloadService';
// Sprint 14 TASK-1402/1406 — AdMob SDK initialization after ATT consent.
import { initAdMob } from '@/services/adService';
// 인앱 리뷰 노출 판단용 — 앱 실행 횟수를 센다(시트는 여기서 띄우지 않는다).
import { recordAppOpen } from '@/services/storeReviewService';
import { requestTrackingPermissionsAsync } from 'expo-tracking-transparency';
import { useColors } from '@/hooks/useColors';
import { APP_BRAND } from '@/constants/config';
import { logError } from '@/lib/errorLogger';
import { useOnboardingStore } from '@/stores/onboardingStore';
import { trackFunnel } from '@/services/funnelService';
import { useFonts } from 'expo-font';
import { BRAND_FONT, BRAND_FONT_ASSETS } from '@/constants/fonts';
import { markBrandFontsReady } from '@/lib/brandFontsReady';
import { Ionicons, FontAwesome } from '@expo/vector-icons';
import { Text } from '@/components/common/AppText';

// E2E / DEV builds: suppress RevenueCat SDK configuration warnings that appear as
// Console Error overlays and block Maestro test interactions.
// These warnings are expected in dev environments without a real RC project setup.
if (__DEV__) {
  LogBox.ignoreLogs([
    'RevenueCat',
    '[RevenueCat]',
    'RevenueCat SDK',
    'RNPurchases',
    'NSURLSession',
    'VirtualizedList',
    'ReactImageView',
  ]);
}
initSentry();

// ─── Auth guard ───────────────────────────────────────────────────────────────

/**
 * Handles all routing based on auth state and onboarding completion.
 *
 * Routing priority:
 *  1. While auth is loading — do nothing (prevents redirect flash)
 *  2. Unauthenticated → /auth/login  (onboarding is gated behind auth)
 *  3. Authenticated + onboarding not done → /onboarding
 *  4. Authenticated + in auth/onboarding group (onboarding done) → /(tabs)
 *
 * Onboarding runs AFTER login so that account deletion (which signs the user
 * out but keeps the onboarding flag) cannot push the first-run onboarding
 * flow in front of the login screen.
 */
/**
 * Auth-routing guard.
 *
 * Returns `routingReady` so the root layout can hide the Stack behind a
 * splash until the auth + onboarding state has been resolved AND the
 * router has arrived at the correct route. Without this gate the user
 * briefly sees the default route (e.g. Home) before the redirect to
 * /auth/login lands. Sprint 19 fix.
 */
function useAuthGuard(): { routingReady: boolean } {
  const { isAuthenticated, isLoading } = useAuthStore();
  const segments = useSegments();
  const router = useRouter();

  // 온보딩 완료 플래그 — 공유 store 에서 읽는다. 온보딩 완료 시 store.complete()
  // 가 `done` 을 **동기적으로** true 로 바꾼 뒤 navigate 하므로, 가드가 stale false
  // 로 /onboarding 으로 되돌리는 레이스(온보딩 두 번 + 로그인 화면 깜빡)가 사라진다.
  // null = 아직 hydrate 안 됨, true/false = 결과.
  //
  // 🔴 2.0(LEAD 12-20 «첫 소개 화면 없앰»): 소개 3장(/onboarding)을 더는 거치지 않는다.
  //    저장소 읽기(hydrate) 대기만 남기고 읽은 뒤에는 늘 «완료»로 본다 → 로그인하면 바로 탭
  //    → 커플 이동 규칙(useCoupleGate)이 «우리 언제부터?» 화면으로 보낸다.
  //    /onboarding 에 들어오면 아래 가드가 로그인 = 탭 · 비로그인 = 로그인 화면으로 돌려보낸다.
  //    12-31 그림 안내(GuideGate)는 화면이 아니라 탭 위 덮개라 이 이동 규칙과 상관없다.
  const onboardingStored = useOnboardingStore((s) => s.done);
  const onboardingDone = onboardingStored === null ? null : true;

  /**
   * 마지막으로 가드가 "교정을 시도/확인한" route(segments) 시그니처.
   *
   * 같은 wrong route 에서의 단순 재렌더는 중복 replace 를 막되, 새 네비게이션
   * (segments 변경)마다 1회 교정을 허용한다. 기존 구현은 target 기준이라 한 번
   * 보낸 target 으로는 영영 재교정하지 않았고, 사용자가 뒤로가기로 wrong route 에
   * 돌아오면 routedCorrectly=false 가 풀리지 않아 무한 AppSplash 에 갇혔다
   * (2026-06-09 "카카오 취소 후 뒤로가기 → 무한 스켈레톤" 회귀).
   */
  const lastGuardedSegRef = useRef<string | null>(null);

  // 앱 시작 시 1회 hydrate. 이후 갱신은 onboarding 화면의 store.complete() 가 담당.
  useEffect(() => {
    void useOnboardingStore.getState().hydrate();
    // 퍼널의 분모. 이 줄이 있어야 "앱은 켰는데 어느 화면에도 도달하지 못한" 경우까지
    // 셀 수 있다. 실패해도 조용히 삼키므로 부팅 경로에 영향을 주지 않는다.
    void trackFunnel('app_open');
  }, []);

  useEffect(() => {
    // Wait for both auth hydration and AsyncStorage read to complete
    if (isLoading || onboardingDone === null) return;

    const inAuthGroup    = segments[0] === 'auth';
    // v1.2.7 — 관리자 대시보드 (/admin/...) 는 가드 우회. 자체 isAdmin
    // RPC 가드 + 비-로그인 시 로그인 안내 자체 처리.
    const inAdmin        = segments[0] === 'admin';
    // 2026-06-04 게스트 진입: (tabs) 와 그 첫 페인트("/" = 빈 segments) 는
    // 비로그인도 허용한다. 둘러보기 화면은 게스트로 렌더되고, 계정 중심 탭
    // (my/spaces/analytics) · 로그인 필수 스택 화면은 화면 자체에서 GuestGate /
    // 로그인 유도로 처리한다.
    // Cast as the routedCorrectly block does: expo-router's tuple type omits
    // the empty-segments ("/" first paint) case that occurs at runtime.
    const inTabs         = segments[0] === '(tabs)' || (segments as readonly string[]).length === 0;
    // 2.0 커플 초대 수락(/couple/accept/<코드>)은 로그인 전에도 연다 — 화면이 코드를 보관하고 로그인을 권한다.
    const inCoupleAccept = segments[0] === 'couple' && (segments as readonly string[])[1] === 'accept';

    // Compute the target path without immediately calling replace()
    let target: string | null = null;
    if (isAuthenticated) {
      // 로그인 후 로그인 화면 경로에 있으면 탭으로. (2.0: 소개 화면(/onboarding) 파일을 지웠고
      // onboardingDone 은 읽은 뒤 늘 true 라 «소개 화면으로 보내기» 갈래는 없앴다 — 옛 주소는 없는 화면으로 간다)
      if (onboardingDone && inAuthGroup) target = '/(tabs)';
    } else {
      // Guest: free to browse the main tabs + auth screens (+ self-gated admin).
      // Only login-required STACK routes (event/create, space/*, settings, …)
      // bounce to /auth/login. Onboarding stays post-login (avoids re-running
      // it after account deletion).
      if (!inAuthGroup && !inAdmin && !inTabs && !inCoupleAccept) target = '/auth/login';
    }

    // 같은 route 에서의 단순 재렌더는 중복 replace 를 막되(replace → segments
    // change → re-run → replace 루프 방지), 새 네비게이션(segments 변경)마다
    // 1회 교정을 허용한다. 그래야 뒤로가기로 wrong route 에 돌아와도 가드가
    // 다시 올바른 곳으로 보내 무한 AppSplash 에 갇히지 않는다.
    // dedup 시그니처에 인증/온보딩 상태를 포함한다. route(segments) 가 그대로여도
    // 인증 상태가 바뀌면(예: settings/account 같은 로그인-필수 스택 화면에서
    // 제자리 로그아웃) 교정을 1회 다시 허용해야 한다. segments 만 키로 쓰면
    // logout-in-place 시 segSig 가 안 바뀌어 /auth/login 교정이 skip 되고,
    // routedCorrectly=false 로 남아 AppSplash(스켈레톤)에 무한히 갇혔다(2026-07-01 수정).
    const segSig = `${isAuthenticated ? 1 : 0}|${onboardingDone ? 1 : 0}|${(segments as readonly string[]).join('/')}`;
    if (target) {
      if (lastGuardedSegRef.current !== segSig) {
        lastGuardedSegRef.current = segSig;
        // 둘러보던 탭 위에 로그인 화면이 얹혀 있다 → 바꿔 끼우면 탭이 두 겹이 되어, 홈에서 «뒤로»를 누르면
        // 앱이 닫히지 않고 홈이 또 나온다. 이미 있는 탭으로 돌아가고, 없으면(웹 콜백 등) 바꿔 끼운다.
        if (target === '/(tabs)') router.dismissTo('/(tabs)');
        else router.replace('/auth/login');
      }
    } else {
      // 올바른 route 에 도착 — 다음 이탈을 교정할 수 있도록 현재 위치를 기록.
      lastGuardedSegRef.current = segSig;
    }
  }, [isAuthenticated, isLoading, onboardingDone, segments, router]);

  // routingReady = (a) auth + onboarding hydrated AND (b) the current route
  // already matches what the guard wants. The second check handles the
  // first-render flash where Stack would otherwise paint the default
  // /(tabs) screen for an unauthenticated user before replace() lands.
  // Cast to a generic readonly string array so we can safely test for
  // length === 0 (the empty-segments first-paint state). expo-router's
  // tuple type doesn't include the empty case but it does occur at runtime.
  const segs = segments as readonly string[];
  const hydrated = !isLoading && onboardingDone !== null;
  const inAuthGroup  = segs[0] === 'auth';
  const inTabs       = segs[0] === '(tabs)' || segs.length === 0;
  // v1.2.7 — /admin/* 은 어떤 인증 상태에서도 routedCorrectly = true.
  // 자체 가드 (isAdmin RPC + 화면 내 비-로그인 안내) 가 처리.
  const inAdminRoute = segs[0] === 'admin';
  let routedCorrectly = false;
  if (hydrated) {
    if (inAdminRoute) {
      routedCorrectly = true;
    } else if (isAuthenticated) {
      routedCorrectly = !!onboardingDone && !inAuthGroup;
    } else {
      // Guest: correct when on an allowed route — auth screens OR the main
      // tabs (2026-06-04 guest entry). Login-required stack routes stay
      // "wrong" so the effect above bounces them to /auth/login.
      routedCorrectly = inAuthGroup || inTabs || (segs[0] === 'couple' && segs[1] === 'accept');
    }
    // Empty segments (= "/") first-paint: correct for a guest (→ tabs home)
    // and for an onboarded authenticated user; wrong for a not-yet-onboarded
    // authenticated user (they must reach /onboarding first).
    if (segs.length === 0) {
      routedCorrectly = isAuthenticated ? !!onboardingDone : true;
    }
    // Modal routes (segs[0] === 'event' / 'space' / etc.) are always OK
    // when authenticated — they sit on top of (tabs) and aren't part of the
    // routing decision tree above.
    if (isAuthenticated && onboardingDone && !inAuthGroup && !inTabs) {
      routedCorrectly = true;
    }
  }
  return { routingReady: hydrated && routedCorrectly };
}

// ─── Component ────────────────────────────────────────────────────────────────

/** 비밀번호를 이만큼 이어서 틀리면 잠깐 기다리게 한다 · 기다리는 시간(ms) */
const PIN_MAX_TRIES = 5;
const PIN_WAIT_MS = 30_000;

/** iOS 는 모달(시트·전체 화면)이 앱 맨 위에 따로 떠서 잠금이 그 뒤에 깔린다 → 잠금을 창 맨 위로 올린다 */
const LockLayer = Platform.OS === 'ios' ? FullWindowOverlay : Fragment;

/**
 * Lock screen overlay — shown on top of all content when app lock is active.
 * Uses the current theme's colors and i18n translations.
 *
 * Sprint 15 TASK-1510: supports both biometric auth and 4-digit PIN. The
 * overlay picks a default mode based on what the user has enabled:
 *   - biometrics only  → prompts Face ID / Touch ID immediately
 *   - PIN only         → shows the PIN keypad
 *   - both enabled     → prompts biometrics first, offers "Use passcode"
 *                        to fall back to the PIN keypad on failure
 *
 * @param onUnlock - Called after successful authentication
 */
function LockOverlay({ onUnlock }: { onUnlock: () => void }) {
  const { t } = useTranslation();
  const { isEnabled: bioEnabled, pinEnabled } = useAppLockStore();

  const [isAuthenticating, setIsAuthenticating] = useState(false);
  /** True while showing the PIN keypad (either by choice or by fallback). */
  const [showPinPad,       setShowPinPad]       = useState(false);
  /** Tracks whether biometrics is actually usable on this device. */
  const [bioAvailable,     setBioAvailable]     = useState<boolean | null>(null);
  /** PIN error line. */
  const [pinError,         setPinError]         = useState<string | null>(null);
  /** Counter used to reset the PinPad's in-progress digits after an error. */
  const [pinResetKey,      setPinResetKey]      = useState(0);
  /** 이어서 틀린 횟수 · 다시 해도 되는 시각(ms). 화면에 그리지 않아 ref */
  const wrongTries = useRef(0);
  const waitUntil = useRef(0);

  // 글을 쓰다 잠겼으면 자판이 잠금 위로 올라와 숫자 0 과 아래 링크를 가린다
  useEffect(() => { Keyboard.dismiss(); }, []);

  // Discover biometric availability once on mount; decide the initial mode.
  useEffect(() => {
    let cancelled = false;
    isBiometricAvailable().then((avail) => {
      if (cancelled) return;
      setBioAvailable(avail);
      // If biometrics isn't possible (device or disabled), jump straight to PIN.
      if (pinEnabled && (!bioEnabled || !avail)) {
        setShowPinPad(true);
      }
    });
    return () => { cancelled = true; };
  }, [bioEnabled, pinEnabled]);

  /** Prompt biometric auth; on failure, surface the PIN fallback if available. */
  const handleAuthenticate = async () => {
    setIsAuthenticating(true);
    try {
      const result = await authenticate(t('settings.authenticate'));
      if (result.success) {
        onUnlock();
      } else if (pinEnabled) {
        // Seamless fallback — most users won't know biometrics failed, they
        // just see the keypad appear instead of the unlock button.
        setShowPinPad(true);
      }
    } finally {
      setIsAuthenticating(false);
    }
  };

  /** Verify the 4-digit PIN and unlock on match. */
  const handlePinComplete = async (pin: string) => {
    const waiting = Date.now() < waitUntil.current;
    if (!waiting && await verifyPin(pin)) {
      onUnlock();
      return;
    }
    if (!waiting) wrongTries.current += 1;
    if (wrongTries.current >= PIN_MAX_TRIES) {
      wrongTries.current = 0;
      waitUntil.current = Date.now() + PIN_WAIT_MS;
    }
    setPinError(t(Date.now() < waitUntil.current ? 'pin_lock.wait' : 'pin_lock.incorrect'));
    setPinResetKey((k) => k + 1);
  };

  /** 비밀번호를 잊음 — 휴대폰 잠금(얼굴·지문·기기 비밀번호)으로 본인 확인 → 앱 비밀번호를 지우고 연다 */
  const handleForgotPin = async () => {
    const result = await authenticate(t('pin_lock.forgot_body'));
    if (!result.success) return;
    await clearPin();
    await useAppLockStore.getState().setPinEnabled(false);
    onUnlock();
  };

  // ── 숫자 4자리 ──
  if (showPinPad) {
    return (
      <View style={lockStyles.overlay}>
        <PinPad
          label={t('pin_lock.enter')}
          subLabel={pinError ?? undefined}
          subLabelIsError={!!pinError}
          onChange={(v) => { if (v.length === 0) setPinError(null); }}
          onComplete={(pin) => void handlePinComplete(pin)}
          resetKey={pinResetKey}
        />
        {/* 둘 다 켰으면 얼굴·지문으로 돌아갈 길 */}
        {bioEnabled && bioAvailable && (
          <TouchableOpacity style={lockStyles.link} onPress={() => { setShowPinPad(false); setPinError(null); }}>
            <Text style={lockStyles.linkText}>{t('pin_lock.use_biometric')}</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity style={lockStyles.link} onPress={() => void handleForgotPin()} testID="lock-forgot-pin">
          <Text style={lockStyles.linkText}>{t('pin_lock.forgot')}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  // ── 얼굴·지문(숫자도 켰으면 아래에 갈아타기 링크) ──
  return (
    <View style={lockStyles.overlay}>
      <LoveLetter width={120} />
      <Text style={lockStyles.title}>{APP_BRAND}</Text>
      <View style={lockStyles.button}>
        <CrayonButton label={t('settings.authenticate')} onPress={() => void handleAuthenticate()} loading={isAuthenticating} testID="lock-authenticate" />
      </View>
      {pinEnabled && (
        <TouchableOpacity style={lockStyles.link} onPress={() => setShowPinPad(true)}>
          <Text style={lockStyles.linkText}>{t('pin_lock.use_pin')}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

const lockStyles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 18, backgroundColor: CRAYON.paper, zIndex: 9999 },
  title: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 40, color: CRAYON.ink },
  button: { width: '80%', maxWidth: 280 },
  link: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 16 },
  linkText: { fontSize: 14, color: CRAYON.inkSub, textDecorationLine: 'underline' },
});

/** 커플 연결 요청·수락 알림인가(096) */
const isJoinNotification = (type: unknown) => type === 'couple_join_request' || type === 'couple_join_approved';

/** 약속(109)·일정 바꾸기(111)의 요청·답 알림인가 */
const isPlanNotification = (type: unknown) => type === 'couple_date_request' || type === 'couple_date_answer'
  || type === 'couple_event_change' || type === 'couple_event_change_answer';

/**
 * 누른 알림에 맞는 화면을 연다.
 * @param data   - 알림에 실린 값. 기기 알림은 eventId, 서버 알림은 event_id 로 온다
 * @param router - expo-router
 */
function openNotification(data: Record<string, unknown>, router: ReturnType<typeof useRouter>): void {
  const eventId = data['eventId'] ?? data['event_id'];
  // 상대가 여럿이면 알림을 보낸 상대의 화면이 열리게 한다(연결이 바뀐 알림이면 다시 읽기도 한다)
  if (typeof data['space_id'] === 'string' && data['type'] !== 'couple_ended') void useCoupleStore.getState().selectCouple(data['space_id']);
  switch (data['type']) {
    case 'event':
    case 'reminder':
    case 'event_reminder':
    case 'event_added':
    case 'event_updated':
      // 그 일정으로 — 일정 번호가 없으면 캘린더
      router.push(eventId ? `/event/${String(eventId)}` : '/(tabs)/calendar');
      break;
    case 'event_deleted':
      // 지워진 일정이라 열 화면이 없다
      router.push('/(tabs)/calendar');
      break;
    case 'couple_nudge':
    case 'couple_answer':
      // 콕 찌르기(085)·상대가 답함(105) — 오늘의 질문으로
      router.push('/(tabs)/question');
      break;
    case 'couple_mood':
    case 'couple_call':
      // 상대가 마음 날씨를 바꿈(100)·홈에서 부름(112) — 홈으로
      router.push('/(tabs)');
      break;
    case 'milestone':
      // 기념일 기기 알림(milestoneReminderService) — 당일이면 축하 장면이 있는 홈으로
      // before = 며칠 전 알림인가. when 은 디데이(110) 전에 예약해 둔 알림의 것
      router.push(data['before'] === 0 || data['when'] === 'day' ? '/(tabs)' : '/couple/anniversaries');
      break;
    case 'couple_drawing':
      // 상대가 그림을 보냄(092) — 낙서장으로
      router.push('/(tabs)/photos?tab=drawings');
      break;
    case 'couple_photo':
      // 상대가 사진을 올림(105) — 사진 탭으로
      router.push('/(tabs)/photos?tab=photos');
      break;
    case 'couple_draw_call':
      // 상대가 같이 그리자고 부름(103) — 이미 그리는 중이면 화면을 겹쳐 열지 않는다
      router.navigate('/couple/draw');
      break;
    case 'couple_letter':
      // 상대의 편지가 왔거나 열리는 날이 됨(104)
      router.navigate('/couple/letters');
      break;
    case 'couple_date_request':
    case 'couple_date_answer':
    case 'couple_event_change':
    case 'couple_event_change_answer':
      // 상대가 약속을 청했거나 답함(109) · 내 일정을 바꾸자고 하거나 답함(111) — 캘린더 맨 위 카드에 보인다. 이미 캘린더면 화면이 다시 읽지 않으니 신호를 준다
      usePlanSignalStore.getState().ring();
      router.push('/(tabs)/calendar');
      break;
    case 'couple_location_digest':
      // 30일 동안 위치를 준 내역(095)
      router.push('/couple/location-history');
      break;
    case 'couple_ended':
    case 'couple_join_request':
    case 'couple_join_approved':
      // 연결이 바뀜(090·096) — 다시 읽으면 홈이 맞는 화면(지난 기록·확인 시트·커플 홈)을 보여 준다
      void useCoupleStore.getState().refresh();
      router.push('/(tabs)');
      break;
  }
}

export default function RootLayout() {
  // Vector-icon fonts are normally bundled into the native app via the
  // Expo prebuild step, but the web build expects the JS bundle to register
  // them explicitly. Without this hook every <Ionicons /> renders as a
  // "square with X" placeholder on Cloudflare Pages. Native platforms hit
  // the font cache on first load and resolve instantly, so this adds no
  // perceivable cost. We block first render until they resolve so we never
  // flash the placeholder glyphs.
  //
  // 1.5.0 브랜드 글꼴(개구·나눔스퀘어라운드, src/constants/fonts.ts):
  //   - 네이티브: 앱에 들어 있는 로컬 파일이라 금방 끝난다 → 아이콘 글꼴과 함께 기다려
  //     첫 화면이 시스템 글꼴로 번쩍였다 바뀌는 걸 막는다.
  //   - 웹: 4개 합쳐 약 5MB 라 기다리면 첫 화면이 몇 초 멈춘다 → 기다리지 않고
  //     별도 useFonts 로 뒤에서 받는다. 받기 전엔 대체 글꼴, 받으면 브라우저가 바꿔 그린다.
  const isWeb = Platform.OS === 'web';
  const [iconAndBrandLoaded, fontError] = useFonts({
    ...Ionicons.font,
    ...FontAwesome.font,
    ...(isWeb ? {} : BRAND_FONT_ASSETS),
  });
  const [webBrandLoaded] = useFonts(isWeb ? BRAND_FONT_ASSETS : {});
  // 🔴 로딩이 실패해도 스플래시에서 멈추지 않게 한다 — 글꼴이 없으면 시스템 글꼴로 그려진다.
  const fontsLoaded = iconAndBrandLoaded || fontError != null;
  // 브랜드 글꼴이 **실제로** 준비됐는가(실패는 제외). 준비 전에는 텍스트가 브랜드 글꼴을 쓰지 않는다 —
  // 스플래시 아래에서 먼저 그려진 화면이 시스템 글꼴 폭으로 굳어 끝 글자가 잘렸다(lib/brandFontsReady).
  const brandFontsReady = isWeb ? webBrandLoaded : iconAndBrandLoaded;
  useEffect(() => {
    if (brandFontsReady) markBrandFontsReady();
  }, [brandFontsReady]);

  const { setUser, setLoading, isAuthenticated, isLoading } = useAuthStore();
  const setPlan = useSubscriptionStore((s) => s.setPlan);
  // 2026-11-27: 부팅이 서버 때문에 멈추면(10초 초과 또는 프로필 조회가 서버에 닿지 않음)
  // 로딩 화면에 연결 안내 + [다시 시도] 를 띄운다. reportUnreachable 은 참조가 고정이라
  // 아래 인증 구독 effect 의존성에 넣어도 다시 구독되지 않는다.
  const { visible: bootNoticeVisible, reportUnreachable } = useBootConnectionNotice(isLoading);
  const router = useRouter();

  // App lock state. `isEnabled` and `lock` are not referenced here because
  // the LockOverlay now owns biometric/PIN prompting; we only need the
  // `isLocked` boolean for the overlay gate and `unlock`/`hydrate` actions.
  const { isLocked, isHydrated: lockKnown, unlock, hydrate } = useAppLockStore();
  /** Track previous AppState to detect background→foreground transitions. */
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);

  // 지난번 값으로 먼저 그린다 — 서버를 기다리지 않는다
  useBootSnapshot();

  // 강제 업데이트 — 켤 때 한 번 확인한다. 최소 버전보다 낮으면 업데이트 화면이 앱을 덮는다
  const [mustUpdate, setMustUpdate] = useState(false);
  useEffect(() => { void mustUpdateApp().then(setMustUpdate); }, []);

  const { routingReady } = useAuthGuard();

  // Web 반응형 본문 폭: 폰 520(현행 유지) / 태블릿 720 / 데스크탑 880.
  // 모바일 앱(Platform.OS !== 'web')은 아래 분기에서 제외돼 영향 없음. (2026-06-08)
  const { width: winWidth } = useWindowDimensions();
  const colors = useColors();
  // 데스크탑(>=1024): 풀폭 — (tabs) 좌측 사이드 네비가 가로를 활용하므로 중앙 maxWidth 해제.
  // 태블릿(600~1023): 720 중앙 + 여백 폴리시. 폰(<600): 520(현행). (S1 2026-06-08)
  const isTabletWeb = Platform.OS === 'web' && winWidth >= 600 && winWidth < 1024;
  const webMaxWidth = winWidth >= 1024 ? undefined : winWidth >= 600 ? 720 : 520;

  // Web-only: sign the user out after 30 minutes of inactivity. Native
  // sessions stay live because the OS lock screen + in-app PIN already
  // protect the device; the threat model on the web (shared computers)
  // is what makes idle-logout worth the friction.
  useIdleLogout();

  // 화면이 바뀔 때마다 Sentry 에 흔적을 남긴다. 2026-08-30 fatal 크래시를 조사할 때
  // **직전 화면을 알 수 없어** 원인을 끝내 특정하지 못했다 — 그 벽을 없애는 한 줄이다.
  useRouteBreadcrumb();

  // Web-only: register the Service Worker + PushSubscription so the
  // smart-reminder pipeline can fan out notifications to open browser
  // tabs the same way it pushes to native devices via Expo. No-op on
  // native, and silently skipped if VAPID isn't configured yet.
  useWebPush();

  // Native-only: keep the home-screen widget snapshot in sync with the
  // event/todo stores. Subscribes to both stores and writes a debounced
  // snapshot to the App Group (iOS) / SharedPreferences-backed AsyncStorage
  // (Android) on every change. No-op on web.
  useWidgetSync();

  // 2.0: 로그인한 동안 앱 언어를 서버에 맞춰 둔다(콕 찌르기 알림을 받는 사람 언어로).
  usePushLocaleSync();
  // 기념일 기기 알림(7일 전·그날 아침)
  useMilestoneReminders();
  // 기기 알림을 서버 일정과 맞춘다(상대가 옮기거나 지운 일정)
  useReminderSync();

  // Midnight rollover for the daily quota. canUseAI() already
  // resets when the date changes, but the UI counter (e.g. "AI 5/5") is
  // only refreshed on next render. Touching the store with the latest
  // ymd at midnight forces a re-render and zeroes out the visible
  // counter without the user having to interact first.
  useEffect(() => {
    const tick = () => {
      const s = useSubscriptionStore.getState();
      // 로컬 timezone 기준 — toISOString() 은 UTC 라 자정 부근에서 하루가
      // 빠른 키가 만들어져 다른 날 데이터가 합쳐질 수 있음.
      const __now = new Date();
      const ymd = `${__now.getFullYear()}-${String(__now.getMonth() + 1).padStart(2, '0')}-${String(__now.getDate()).padStart(2, '0')}`;
      if (s.lastResetDate !== ymd) useSubscriptionStore.setState({ aiUsageToday: 0, lastResetDate: ymd });
    };
    // Check every minute — much cheaper than computing the precise
    // ms-until-midnight handle, and survives device clock changes.
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, []);

  // TASK-1301: Restore the user-persisted language from AsyncStorage on every startup.
  // initI18n() is async so we call it in a useEffect; i18next was already initialised
  // with the system locale at module load time, so there is no flash of untranslated text.
  useEffect(() => {
    void initI18n();
  }, []);

  // 오늘 쓴 AI 횟수·요금제를 되살리고(앱을 껐다 켜면 0 으로 돌아가던 것), 로그인하면 광고로 받은 횟수를 읽는다
  useEffect(() => {
    void useSubscriptionStore.getState().hydrate();
  }, []);
  useEffect(() => {
    if (isAuthenticated) void useSubscriptionStore.getState().refreshCredits();
  }, [isAuthenticated]);

  /*
   * 인앱 리뷰 노출 판단용 — 앱을 켠 횟수를 센다. 여기서 시트를 띄우지는 않는다.
   * 앱을 켠 직후는 "좋은 경험을 한 순간"이 아니라서, 실제 노출은 할 일 완료 같은
   * 긍정 순간(storeReviewService.recordPositiveMoment)에서만 일어난다.
   * 실패해도 무시한다 — 부가 기능이라 앱 시작을 막을 이유가 없다.
   */
  useEffect(() => {
    void recordAppOpen();
  }, []);

  /*
   * Sprint 14 TASK-1406 — Ask for ATT on iOS (first launch only) and then
   * initialize the AdMob SDK. The order is important: initializing AdMob
   * before the user has granted tracking means iOS 14+ requires non-
   * personalized ads for the rest of the session. We gate the prompt with
   * an AsyncStorage flag so users are asked at most once by us (the OS may
   * never re-prompt after an answer, but the flag prevents mounting logic
   * from trying again in the current session if the modal was dismissed).
   *
   * 2.0: 둘러보기·연결 화면에는 광고가 없다 → 커플이 생긴 뒤에만 묻는다(처음 연 화면을 추적 창이 덮지 않게).
   */
  const hasCouple = useCoupleStore((s) => s.couple !== null);
  useEffect(() => {
    if (!hasCouple) return;
    const ATT_ASKED_KEY = 'synclink:att_asked_v1';
    (async () => {
      try {
        if (Platform.OS === 'ios') {
          const already = await AsyncStorage.getItem(ATT_ASKED_KEY);
          if (already === null) {
            const { status } = await requestTrackingPermissionsAsync();
            // 다른 권한 창(알림)이 떠 있으면 iOS 는 묻지 않고 undetermined 를 돌려준다 → 다음에 켤 때 다시 묻는다
            if (status !== 'undetermined') await AsyncStorage.setItem(ATT_ASKED_KEY, '1');
          }
        }
      } catch (err) {
        // Non-fatal — AdMob will still work (NPA if tracking denied).
        console.warn('[root] ATT prompt failed:', err);
      }

      // Initialize AdMob now that tracking status is known.
      try {
        await initAdMob();
      } catch (err) {
        console.warn('[root] initAdMob failed:', err);
      }
    })();
  }, [hasCouple]);

  // TASK-900: Hydrate app lock setting from AsyncStorage on startup.
  useEffect(() => {
    void hydrate();
  }, [hydrate]);

  // TASK-900: Lock the app only on true background→foreground transitions.
  //
  // iOS triggers 'active → inactive → active' for transient events like opening
  // ActionSheet, DatePicker, Control Center swipe, or split-view. Treating
  // 'inactive' as "came from background" caused the lock to fire on every
  // modal/action, breaking the app. Only 'background' is a real foreground return.
  //
  // Deps are intentionally empty: the listener reads isEnabled/lock via getState()
  // so it doesn't re-register on store changes (which would drop events).
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      const prev = appStateRef.current;
      appStateRef.current = nextState;

      if (prev === 'background' && nextState === 'active') {
        const store = useAppLockStore.getState();
        // Sprint 15 TASK-1510: lock if either biometric or PIN lock is on.
        if (store.isEnabled || store.pinEnabled) store.lock();
      }
    });

    return () => subscription.remove();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- reads latest state via getState()
  }, []);

  useEffect(() => {
    // Subscribe to auth state — fires immediately with current session.
    // isLoading stays true until first callback resolves, preventing redirect flash.
    const unsubscribe = onAuthStateChange(async (session) => {
      // 인증 상태 변화(로그인/로그아웃) 시 떠 있을 수 있는 LoginPromptSheet 를 닫는다.
      // 안 닫으면 시트(RN Modal)가 로그인 직후 라우팅 전환(또 다른 modal transition)과
      // 겹쳐 iOS 터치 deadlock → 검은 화면 멈춤(2026-06-05 사용자 실측). 캘린더 picker
      // 멈춤과 동일 메커니즘.
      useLoginPromptStore.getState().close();
      if (session) {
        // 지난번 값과 다른 계정이면 그 값을 치우고 처음부터 읽는다
        const seen = useAuthStore.getState().user;
        if (seen && seen.id !== session.userId) {
          useCoupleStore.getState().reset();
          setUser(null);
          setLoading(true);
        }
        const lookup = await getUserProfile(session.userId);
        if (lookup.kind === 'found') {
          setUser(lookup.row); // also sets isLoading = false
          // 망이 끊긴 채 켰다가 돌아온 때 — 로그인 상태는 그대로라 useCoupleGate 가 연결을 다시 읽지 않는다
          if (useCoupleStore.getState().state === 'error') void useCoupleStore.getState().refresh();
        } else if (lookup.kind === 'unreachable') {
          // 2026-11-27: 서버에 닿지 않음(연결 실패·시간 초과·5xx) — 로딩을 끝내지 않는다.
          // 끝내면 로그인한 사람이 게스트로 떨어진다(11-25 장애 때 실제로 그랬다).
          // 부팅 중이면 로딩 화면에 연결 안내 + [다시 시도] 가 바로 뜬다.
          // 부팅 뒤(토큰 갱신 등으로 다시 불린 경우)엔 아무것도 바꾸지 않는다 — 지금 화면 유지.
          reportUnreachable();
        } else {
          // Profile not found (shouldn't happen with handle_new_user trigger)
          setLoading(false);
        }
      } else {
        // 로그아웃/회원탈퇴(세션 null) 시 로컬 데이터 캐시도 비운다. 안 비우면 탈퇴 후
        // 재로그인해도 이전 계정의 일정·할일·스페이스·Pro 배지가 화면에 그대로 남았다
        // (2026-06-07 실측 "탈퇴하고 재로그인해도 그대로 남음" — 재설치 없이 깨끗해지게).
        // 탭이 떠 있지 않으면 useCoupleGate 가 비우지 않는다 → 연결과 상대별로 들고 있던 값은 여기서도 지운다
        useCoupleStore.getState().reset();
        void clearBootSnapshot();
        clearMilestoneReminders().catch((err) => { void logError({ context: 'rootLayout.clearMilestoneReminders', error: err }); });
        useEventStore.setState({ eventsByDate: {}, fetchedDateKeys: new Set() });
        useTodoStore.setState({ todos: [], notes: [] });
        useSubscriptionStore.getState().setPlan('free');
        useSubscriptionStore.getState().setPartnerPro(false);
        setUser(null); // also sets isLoading = false
      }
    });

    return unsubscribe;
  }, [setUser, setLoading, reportUnreachable]);

  // TASK-800: Initialize RevenueCat and sync Pro status after user authenticates.
  // Non-critical: errors are logged but do not crash the app.
  // Must run after auth so we have the user ID to pass as appUserID to RevenueCat.
  useEffect(() => {
    const authStore = useAuthStore.getState();
    const userId = authStore.user?.id;
    if (!isAuthenticated || !userId) return;

    // Two server-authoritative sources for plan, in order of precedence:
    //   1. users.subscription_plan — set by the RevenueCat webhook AND
    //      by manual LEAD edits via Supabase Studio (admin promotion).
    //   2. RevenueCat's local CustomerInfo cache — only sees the SDK's
    //      view, which is updated client-side after a purchase.
    //
    // Either source returning 'pro' wins; if both say 'free' the user
    // is downgraded (e.g. subscription expired). This closes the gap
    // where DB had 'pro' but RevenueCat hadn't been billed yet, so the
    // client showed Free indefinitely.
    // Build-98 — Android RC API key 빈 값이면 initializePurchases 가 silent
    // skip (Build 88 fix). 이후 checkProStatus 가 Purchases.getCustomerInfo
    // 호출 시 "no singleton" warning. debug build 의 LogBox overlay 에
    // 노이즈로 노출 → 빈 key 환경 (Android pre-launch) 에선 sync 자체 skip.
    // 웹은 결제가 없다 — Android 키로 초기화하면 오류로 끝나 결제한 회원도 Free 로 보였다. DB 만 읽는다.
    const rcKey = Platform.OS === 'web' ? undefined
      : Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_RC_API_KEY_IOS
        : process.env.EXPO_PUBLIC_RC_API_KEY_ANDROID;
    if (!rcKey) {
      // RC 미설정 환경 — sync 건너뛰고 plan 은 DB 에서만 결정.
      (async () => {
        try {
          const { data } = await supabase.from('users').select('subscription_plan').eq('id', userId).maybeSingle();
          const dbPlan = (data as unknown as { subscription_plan?: string } | null)?.subscription_plan;
          setPlan(dbPlan === 'pro' ? 'pro' : 'free');
        } catch {
          // 무시 — plan 미정 = free 유지
        }
      })();
      return;
    }

    initializePurchases(userId)
      .then(() => checkProStatus())
      .then(async (isProFromRC) => {
        let isPro = isProFromRC;
        try {
          const { data } = await supabase
            .from('users')
            .select('subscription_plan')
            .eq('id', userId)
            .maybeSingle();
          // The generated row type is `never` because Database types miss
          // a Relationships entry — cast through unknown to read the
          // string column.
          const dbPlan = (data as unknown as { subscription_plan?: string } | null)
            ?.subscription_plan;
          if (dbPlan === 'pro') isPro = true;
          else if (dbPlan === 'free' && !isProFromRC) isPro = false;
        } catch {
          // Network or table missing — keep RevenueCat's verdict.
        }
        setPlan(isPro ? 'pro' : 'free');
      })
      .catch((err) => {
        // Non-fatal — app works without purchase sync, but route to
        // errorLogger so production traces this in Sentry instead of
        // disappearing into a console nobody reads.
        void logError({ context: 'rootLayout.purchaseSync', error: err });
      });
  }, [isAuthenticated, setPlan]);

  // TASK-403: Initialize push notifications after user authenticates.
  // Non-critical: errors are logged but do not crash the app.
  useEffect(() => {
    if (!isAuthenticated) return;

    // Request permission + register Expo push token
    initializeNotifications().catch((err) => {
      void logError({ context: 'rootLayout.initNotifications', error: err });
    });

    // 위치 공유를 켜 둔 휴대폰이면 이어서 잰다(휴대폰을 껐다 켠 뒤)
    if (Platform.OS !== 'web') {
      restoreLocation().catch((err) => { void logError({ context: 'rootLayout.restoreLocation', error: err }); });
    }

    return undefined;
  }, [isAuthenticated]);

  // 알림을 눌렀을 때의 이동. 화면 이동 규칙(useAuthGuard)이 자리 잡은 뒤에 붙인다 —
  // 그 전에 이동하면 첫 화면으로 되돌려진다.
  useEffect(() => {
    if (!isAuthenticated || !routingReady) return;
    /** 같은 누름이 «꺼진 앱 켜기»와 리스너로 두 번 와도 한 번만 이동한다 */
    let lastTapped: string | null = null;
    const open = (notification: LocalNotification) => {
      const tapped = `${notification.id}:${notification.scheduledFor.getTime()}`;
      if (tapped === lastTapped) return;
      lastTapped = tapped;
      openNotification(notification.data ?? {}, router);
    };
    const cleanup = setupNotificationHandlers(
      // 앱을 보고 있을 때: 띄우는 일은 시스템이 한다. 연결 요청·수락이면 커플 정보만, 약속이면 약속만 다시 읽는다
      (notification) => {
        if (isJoinNotification(notification.data?.['type'])) void useCoupleStore.getState().refresh();
        if (isPlanNotification(notification.data?.['type'])) usePlanSignalStore.getState().ring();
      },
      open,
    );
    const launched = takeLaunchNotification();
    if (launched) open(launched);
    return cleanup;
  }, [isAuthenticated, routingReady, router]);

  useEffect(() => {
    // Handle deep links for Space invite codes.
    //
    // Supported patterns:
    //  - https://synclink.pages.dev/space/<code>  (primary — Universal Link / App Link)
    //  - synclink://space/join/<code>             (custom scheme fallback)
    //  - synclink://join/<code>                   (legacy custom scheme)
    //  - https://synclink.app/space/join/<code>  (old universal link — kept for compatibility)
    //
    // All patterns navigate to /couple/accept/<code> (2.0). 그룹 공간 초대는 «쓸 수 없는 초대»로 안내한다.
    const handleDeepLink = (event: { url: string }) => {
      const { url } = event;
      try {
        const parsed = Linking.parse(url);

        // Pattern 1 (primary): https://synclink.pages.dev/space/<code>
        // DEVOPS 2026-04-28: synclink.pages.dev is the new Universal Link domain.
        // parsed.hostname = 'synclink.pages.dev', parsed.path = '/space/<code>'
        if (
          parsed.hostname === 'synclink.pages.dev' &&
          parsed.path?.startsWith('/space/')
        ) {
          // Strip leading /space/ to get the raw invite code
          const code = parsed.path.replace(/^\/space\//, '').split('/')[0];
          if (code) {
            router.push(`/couple/accept/${encodeURIComponent(code)}`);
            return;
          }
        }

        // Pattern 2 (fallback): synclink://space/join/<code>
        // parsed.hostname = 'space', parsed.path = '/join/<code>'
        if (parsed.hostname === 'space' && parsed.path?.startsWith('/join/')) {
          const code = parsed.path.replace(/^\/join\//, '');
          if (code) {
            router.push(`/couple/accept/${encodeURIComponent(code)}`);
            return;
          }
        }

        // Pattern 3 (legacy): synclink://join/<code>
        // parsed.hostname = 'join', parsed.path = '/<code>'
        if (parsed.hostname === 'join' && parsed.path) {
          const code = parsed.path.replace(/^\//, '');
          if (code) {
            router.push(`/couple/accept/${encodeURIComponent(code)}`);
            return;
          }
        }

        // Pattern 4 (compat): https://synclink.app/space/join/<code>
        // parsed.path = '/space/join/<code>'
        if (
          parsed.scheme === 'https' &&
          parsed.hostname !== 'synclink.pages.dev' &&
          parsed.path?.includes('/space/join/')
        ) {
          const parts = parsed.path.split('/space/join/');
          const code = parts[1]?.split('/')[0];
          if (code) {
            router.push(`/couple/accept/${encodeURIComponent(code)}`);
          }
        }
      } catch {
        // Malformed URL — ignore
      }
    };

    // Custom scheme deep links (synclink://) are only valid on native platforms.
    // On web, Expo Router handles path-based routing automatically.
    if (Platform.OS !== 'web') {
      // Handle deep links when app is already open
      const subscription = Linking.addEventListener('url', handleDeepLink);

      // Handle deep link that launched the app (cold start)
      Linking.getInitialURL().then((url) => {
        if (url) handleDeepLink({ url });
      }).catch(() => undefined);

      return () => subscription.remove();
    }
    return undefined;
  }, [router]);

  return (
    <GestureHandlerRootView style={[{ flex: 1, backgroundColor: colors.background }, isTabletWeb && { backgroundColor: colors.backgroundAlt }]}>
      {/* Web 에서 가운데 정렬(좌우 여백은 화면마다 스스로 둔다 — 지도·사진은 끝까지 채운다). 모바일 앱 (iOS/Android) 은 영향 없음.
          데스크톱/태블릿에서 viewport 전체로 늘어지지 않게 본문을 가운데 좁혀 모바일
          친화를 유지하되, 폭은 화면 크기별로 분기(폰 520 / 태블릿 720 / 데스크톱 880).
          넓어진 좌우 여백은 backgroundAlt 배경 + 본문 좌우 보더로 "앱이 가운데 떠 있는"
          느낌을 정돈한다. (LEAD 2026-05-06, 폭 분기 2026-06-08) */}
      <View
        style={[
          { flex: 1 },
          Platform.OS === 'web' && {
            maxWidth:        webMaxWidth,
            width:           '100%',
            alignSelf:       'center',
          },
          isTabletWeb && {
            backgroundColor:  colors.background,
            borderLeftWidth:  StyleSheet.hairlineWidth,
            borderRightWidth: StyleSheet.hairlineWidth,
            borderColor:      colors.border,
          },
        ]}
      >
      <SafeAreaProvider>
        {/* 'light' = light glyphs for a dark UI, 'dark' = dark glyphs for a light UI. */}
        {/* 2.0: 앱은 늘 밝은 종이(다크 모드 없음) → 상태바 글자는 늘 어두운 색 */}
        <StatusBar style="dark" />
        {/* TASK-900: App lock overlay — rendered above all content when locked */}
        {isLocked && !mustUpdate && <LockLayer><LockOverlay onUnlock={unlock} /></LockLayer>}
        {mustUpdate && <LockLayer><UpdateWall language={i18n.language} /></LockLayer>}
        {/*
          Sprint 15 TASK-1520 — offline banner.
          Rendered at the root so every tab / modal sees it, and below the
          lock overlay so users still know they are offline while locked.
        */}
        <OfflineBanner />
        <GroupGoodbye />
        <GuideGate />
        {/* OTA 업데이트를 조용히 받아 두었다가 1분 이상 비운 뒤 돌아올 때(또는 다음 실행) 적용 — 화면 표시 없음 */}
        <OtaAutoUpdater />
        {/*
          Sprint 19 — auth + routing not yet settled. Render the splash on
          top of the Stack so the user never sees the default-route Home
          screen flash before useAuthGuard's redirect lands.
        */}
        {/* 잠금 설정을 읽기 전에는 걷지 않는다 — 지난번 값으로 바로 뜨는 홈이 잠금보다 먼저 보이지 않게 */}
        {(!routingReady || !fontsLoaded || !lockKnown) && (
          <AppSplash>
            {/* 2026-11-27: 서버 연결 안내 — 부팅이 끝나면 로딩 화면과 함께 사라진다 */}
            {bootNoticeVisible && <BootConnectionNotice onRetry={() => { void reloadApp(); }} />}
          </AppSplash>
        )}
        <Stack
          screenOptions={{
            headerShown: false,
            // 헤더를 켜는 화면의 제목 — react-navigation 자체 Text 라 글꼴을 직접 준다
            // fontWeight normal — 커스텀 글꼴에 굵기 값이 남으면 iOS 에서 잘린다((tabs)/_layout 참고)
            // 준비 전에는 지정하지 않는다 — 없는 글꼴로 잰 폭이 굳어 잘린다(lib/brandFontsReady)
            headerTitleStyle: brandFontsReady
              ? { fontFamily: BRAND_FONT.bodyBold, fontWeight: 'normal' }
              : undefined,
          }}
        >
          <Stack.Screen name="auth/login" />
          <Stack.Screen name="auth/callback" />
          <Stack.Screen name="(tabs)" />
          {/* 2.0 커플 연결(단계 C) */}
          <Stack.Screen name="couple/start" options={{ gestureEnabled: false }} />
          {/* 왼쪽 가장자리에서 그은 획이 «밀어서 뒤로»가 되어 그림이 사라지지 않게 — 나가기는 ✕ */}
          <Stack.Screen name="couple/draw" options={{ gestureEnabled: false }} />
          <Stack.Screen name="couple/accept/[code]" />
          <Stack.Screen name="event/[id]" options={{ presentation: 'modal' }} />
          <Stack.Screen name="event/create" options={{ presentation: 'modal' }} />
          <Stack.Screen name="settings/app-lock" options={{ presentation: 'modal' }} />
          {/* Sprint 15 TASK-1510 — 4-digit PIN settings screen. */}
          <Stack.Screen name="settings/pin" options={{ presentation: 'modal' }} />
        </Stack>
        {/* Guest soft sign-in nudge — driven by loginPromptStore, over the Stack. */}
        <LoginPromptSheet />
        {/* 연결하기 전 «상대에게 보일 이름» — myNameStore 가 연다 */}
        <MyNameSheet />
        {/* 서버를 기다리는 동안 «잠시만요» — withWait 로 감싼 일 */}
        <WaitOverlay />
      </SafeAreaProvider>
      </View>
    </GestureHandlerRootView>
  );
}
