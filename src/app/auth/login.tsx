/**
 * Login screen — Google, Kakao, Apple sign-in.
 * Order: Google → Kakao → Apple (iOS only)
 */

import { useRef, useState, useEffect } from 'react';
import {
  View,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  KeyboardAvoidingView,
  ScrollView,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Ionicons, FontAwesome } from '@expo/vector-icons';
import { LoveLetter } from '@/components/couple/CoupleArt';
import { APP_BRAND } from '@/constants/config';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { useAndroidKeyboardInset } from '@/hooks/useAndroidKeyboardInset';
import { trackFunnel } from '@/services/funnelService';
import {
  signInWithGoogle,
  signInWithKakao,
  signInWithApple,
  signInWithEmail,
} from '@/services/authService';
import { Text, TextInput } from '@/components/common/AppText';

type Provider = 'google' | 'kakao' | 'apple' | 'dev';

// 개발자 로그인(이메일 칸) — 기본은 어디서도 안 보인다(12-22 LEAD «개발자 로그인도 빼»).
// 시험 도구가 시험 계정으로 들어갈 때만 켠다. 세 조건이 모두 맞아야 보인다:
//   1. 개발 묶음(`__DEV__`) — 스토어·TestFlight·운영 웹 묶음에서는 블록째 지워진다.
//   2. 운영 환경이 아님(`EXPO_PUBLIC_APP_ENV` ≠ production) — `npm run web` 미리보기도 __DEV__ 라서.
//   3. 서버를 켤 때 `EXPO_PUBLIC_DEV_LOGIN=1` 을 줬음 — 스토어 그림 찍기(`scripts/store-screenshots/capture.mjs`)·
//      Maestro 흐름(`e2e/flows/01_login.yaml`)용. `.env` 에는 넣지 않는다(넣으면 화면을 보는 사람에게도 다시 보인다).
// 지우지 않고 숨기는 까닭: 위 두 도구가 이 칸으로 로그인한다. 소셜 로그인은 자동화로 통과할 수 없다.
const IS_DEV_BUILD = __DEV__
  && process.env.EXPO_PUBLIC_APP_ENV !== 'production'
  && process.env.EXPO_PUBLIC_DEV_LOGIN === '1';

// Shared password of the `@synclink.test` QA accounts, used to log in from a single
// field because Maestro cannot reliably move focus to the password input on iOS.
// It is read from the environment rather than hardcoded: this repository is public.
// Set EXPO_PUBLIC_E2E_PASSWORD in `.env` to use it; when unset the shortcut simply
// does nothing and the typed password is used as normal.
// `__DEV__` 로 감싸야 회원이 받는 묶음에서 값이 빠진다 — 안 감싸면 앱 업데이트 파일에 비밀번호가 글자 그대로 남는다(12-26 확인).
const E2E_PASSWORD = __DEV__ ? process.env.EXPO_PUBLIC_E2E_PASSWORD : undefined;

// 심사용 이메일 로그인 — Google Play 검토자는 새 계정·개인 계정을 쓸 수 없어 아이디·비밀번호가 필요하다.
// 편지 그림을 이 횟수만큼 누르면 이메일 칸이 나온다(누르는 법은 Play Console «로그인 세부정보»에 적는다).
// 비밀번호는 코드에 없다. iOS 심사는 Apple 로그인으로 통과하므로 Android 에서만 켠다.
const REVIEW_TAPS = 5;

export default function LoginScreen() {
  // 퍼널: 로그인 화면에 도달. 여기서 멈춘 사람이 곧 로그인 마찰이다.
  useEffect(() => { void trackFunnel('login_view'); }, []);

  const { t } = useTranslation();
  const [loading, setLoading] = useState<Provider | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Dev-only login state
  const [devEmail, setDevEmail]       = useState('');
  const [devPassword, setDevPassword] = useState('');
  // Ref for password field — used for returnKeyType="next" focus transfer (E2E test support)
  const passwordInputRef = useRef<import('react-native').TextInput>(null);

  // 편지 그림을 누른 횟수 — REVIEW_TAPS 에 닿으면 심사용 이메일 칸을 보인다
  const [letterTaps, setLetterTaps] = useState(0);
  // Android 는 자판이 떠도 화면이 줄지 않아 이메일 칸이 가려진다 → 자판 높이만큼 아래를 비운다
  const keyboard = useAndroidKeyboardInset(false);
  const showEmailLogin = IS_DEV_BUILD || (Platform.OS === 'android' && letterTaps >= REVIEW_TAPS);

  const isLoading = loading !== null;

  async function handleSignIn(provider: Provider) {
    if (isLoading) return;
    setLoading(provider);
    setError(null);

    try {
      if (provider === 'dev') {
        await signInWithEmail(devEmail.trim(), devPassword);
      } else {
        const fn = provider === 'google'
          ? signInWithGoogle
          : provider === 'kakao'
            ? signInWithKakao
            : signInWithApple;
        await fn();
      }
      // 퍼널: 로그인 성공. login_view 는 있는데 이게 없는 anon_id 가
      // "로그인에서 막힌 사람"이다. 취소(isCancelError)는 실패로 세지 않으므로
      // 여기서만 남긴다.
      void trackFunnel('signed_in');
      // 로그인 성공 후 라우팅은 useAuthGuard 가 단독으로 처리한다
      // (신규 → /onboarding, 기존 → /(tabs)). 예전엔 여기서 '/(tabs)' 로 무조건
      // replace 한 뒤 가드가 신규 유저를 다시 /onboarding 으로 보내, 온보딩이 두 번
      // 뜨거나 로그인(SNS) 화면이 깜빡인 뒤 홈으로 가는 더블 네비게이션이 생겼다.
      // 수동 replace 제거 → 가드의 단일 라우팅에 위임(2026-06-06 수정).
    } catch (err: unknown) {
      if (isCancelError(err)) return;
      setError(err instanceof Error ? err.message : t('auth.login.error'));
    } finally {
      setLoading(null);
    }
  }

  return (
    <SafeAreaView style={styles.container}>
      {/*
       * Wrap the login form in a KeyboardAvoidingView + ScrollView so that
       * the dev email/password TextInputs (and any future email login form)
       * remain visible above the software keyboard on iOS. Android 는
       * useAndroidKeyboardInset 이 준 높이로 아래를 비운다(edge-to-edge 라 resize 가 안 먹는다).
       * Sprint 14 TASK-1411.
       */}
      <KeyboardAvoidingView
        style={[styles.flex, { paddingBottom: keyboard }]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
      <View style={styles.content}>

        {/* 그림(하트로 봉한 편지 = 앱 아이콘) · 이름 · 한 줄 */}
        <View style={styles.hero}>
          <TouchableOpacity
            testID="login-letter"
            activeOpacity={1}
            accessible={false}
            onPress={() => setLetterTaps((n) => n + 1)}
          >
            <LoveLetter width={132} />
          </TouchableOpacity>
          <Text style={styles.logo}>{APP_BRAND}</Text>
          <Text style={styles.tagline}>{t('auth.login.tagline')}</Text>
        </View>

        <View style={styles.buttons}>

          {/* Google — iOS & Android */}
          <TouchableOpacity
            testID="login-button-google"
            style={[styles.button, styles.googleButton, isLoading && styles.disabled]}
            onPress={() => handleSignIn('google')}
            disabled={isLoading}
            accessibilityLabel="Google로 로그인"
          >
            {loading === 'google'
              ? <ActivityIndicator color="#000000" />
              : (
                /*
                 * Row-layout button body: left-aligned brand icon + centred label.
                 * The icon is absolutely positioned so the text remains centred
                 * regardless of icon width — keeps all three buttons visually
                 * aligned with each other.
                 */
                <View style={styles.buttonRow}>
                  {/* Google "G" logo — FontAwesome bundles the official glyph */}
                  <FontAwesome
                    name="google"
                    size={20}
                    color="#4285F4"
                    style={styles.buttonIcon}
                  />
                  <Text style={[styles.buttonText, styles.googleText]}>{t('auth.login.google')}</Text>
                </View>
              )
            }
          </TouchableOpacity>

          {/*
            Kakao — iOS, Android and web. The custom Edge Function
            (`kakao-auth`) supports both deep-link and HTTPS return paths;
            authService.signInWithKakao routes the appropriate appReturn
            based on Platform.OS. On web the browser pops the Kakao
            consent page and bounces back to `${origin}/auth/callback`.
            For local web testing (`npm run web`) the LEAD must register
            `http://localhost:8081/auth/callback` as a redirect URI in
            the Kakao Developer Console.
          */}
          <TouchableOpacity
            style={[styles.button, styles.kakaoButton, isLoading && styles.disabled]}
            onPress={() => handleSignIn('kakao')}
            disabled={isLoading}
            testID="login-button-kakao"
            accessibilityLabel={t('common.a11y_login_kakao')}
          >
            {loading === 'kakao'
              ? <ActivityIndicator color="#3A1D1D" />
              : (
                <View style={styles.buttonRow}>
                  <Ionicons
                    name="chatbubble"
                    size={20}
                    color="#3A1D1D"
                    style={styles.buttonIcon}
                  />
                  <Text style={[styles.buttonText, styles.kakaoText]}>{t('auth.login.kakao')}</Text>
                </View>
              )
            }
          </TouchableOpacity>

          {/*
            Apple — v1.2.9: web/Android 도 활성. iOS 는 native
            AppleAuthentication, web/Android 는 Supabase OAuth redirect
            (signInWithApple 내부에서 분기 처리).
            ⚠ 실작동 위해 Supabase Dashboard 에서 Apple provider 설정 필요
            (Service ID + 도메인 + 키 등록).
          */}
          {(
            <TouchableOpacity
              style={[styles.button, styles.appleButton, isLoading && styles.disabled]}
              onPress={() => handleSignIn('apple')}
              disabled={isLoading}
              testID="login-button-apple"
              accessibilityLabel="Apple로 로그인"
            >
              {loading === 'apple'
                ? <ActivityIndicator color="#FFFFFF" />
                : (
                  <View style={styles.buttonRow}>
                    <Ionicons
                      name="logo-apple"
                      size={22}
                      color="#FFFFFF"
                      style={styles.buttonIcon}
                    />
                    <Text style={[styles.buttonText, styles.appleText]}>{t('auth.login.apple')}</Text>
                  </View>
                )
              }
            </TouchableOpacity>
          )}

        </View>

        {/* 이메일 로그인 — 개발 도구 또는 Android 심사용(편지 그림 5번)일 때만 */}
        {showEmailLogin && (
          <View testID="login-dev-section" style={styles.devSection}>
            {IS_DEV_BUILD && <Text style={styles.devLabel}>{t('auth.login.dev_section')}</Text>}
            <TextInput
              testID="login-dev-email"
              style={styles.devInput}
              // Build-80 LEAD ISSUE-019: i18n 미준비 race 에서 'undefined'
              // 노출 방지. fallback 한국어 명시.
              placeholder={t('auth.login.email_placeholder', '이메일')}
              placeholderTextColor={CRAYON.inkSub}
              value={devEmail}
              onChangeText={setDevEmail}
              autoCapitalize="none"
              autoCorrect={false}
              spellCheck={false}
              keyboardType="email-address"
              // E2E: returnKeyType="done" so pressing Return submits directly.
              // Maestro cannot reliably transfer focus to the password field via
              // tapOn on iOS (XCTest limitation), so we use a single-field flow:
              // E2E test accounts (@synclink.test) use a fixed password injected below.
              returnKeyType="done"
              onSubmitEditing={() => {
                // E2E: @synclink.test 계정은 공용 패스워드로 직접 로그인
                // Return 키를 누르면 자동으로 로그인 처리
                if (E2E_PASSWORD && devEmail.trim().endsWith('@synclink.test')) {
                  if (isLoading) return;
                  setLoading('dev');
                  setError(null);
                  signInWithEmail(devEmail.trim(), E2E_PASSWORD)
                    .then(() => router.dismissTo('/(tabs)'))
                    .catch((err: unknown) => {
                      if (!isCancelError(err)) {
                        setError(err instanceof Error ? err.message : t('auth.login.error'));
                      }
                    })
                    .finally(() => setLoading(null));
                } else {
                  passwordInputRef.current?.focus();
                }
              }}
              blurOnSubmit={false}
              editable={!isLoading}
            />
            <TextInput
              ref={passwordInputRef}
              testID="login-dev-password"
              style={styles.devInput}
              placeholder={t('auth.login.password_placeholder', '비밀번호')}
              placeholderTextColor={CRAYON.inkSub}
              value={devPassword}
              onChangeText={setDevPassword}
              // In __DEV__ builds, disable secureTextEntry so Maestro E2E can
              // reliably focus and input into this field via tapOn(testID).
              // secureTextEntry prevents Maestro from transferring focus on iOS.
              // Production / TestFlight builds never show this section (IS_DEV_BUILD).
              secureTextEntry={!__DEV__}
              returnKeyType="done"
              editable={!isLoading}
            />
            <TouchableOpacity
              testID="login-dev-submit"
              style={[styles.button, styles.devButton, isLoading && styles.disabled]}
              onPress={() => {
                // E2E: @synclink.test 계정은 공용 패스워드로 직접 로그인
                // (setDevPassword는 비동기 state update로 stale closure 문제 발생)
                if (E2E_PASSWORD && devEmail.trim().endsWith('@synclink.test') && !devPassword) {
                  if (isLoading) return;
                  setLoading('dev');
                  setError(null);
                  signInWithEmail(devEmail.trim(), E2E_PASSWORD)
                    .then(() => router.dismissTo('/(tabs)'))
                    .catch((err: unknown) => {
                      if (!isCancelError(err)) {
                        setError(err instanceof Error ? err.message : t('auth.login.error'));
                      }
                    })
                    .finally(() => setLoading(null));
                } else {
                  handleSignIn('dev');
                }
              }}
              disabled={isLoading || !devEmail}
            >
              {loading === 'dev'
                ? <ActivityIndicator color="#fff" />
                : <Text style={styles.devButtonText}>{t('auth.login.dev_button')}</Text>
              }
            </TouchableOpacity>
          </View>
        )}

        {error !== null && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{error}</Text>
          </View>
        )}

        <Text style={styles.legal}>
          {t('auth.login.legal')}
        </Text>

      </View>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function isCancelError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  const msg = err.message.toLowerCase();
  return msg === 'cancelled' || msg.includes('canceled') || msg.includes('user_cancelled');
}

/** 로그인 회사 버튼 색은 각 회사 규정이라 크레용 색으로 바꾸지 않는다 — 모양(알약)만 맞춘다 */
const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: CRAYON.paper },
  flex: { flex: 1 },
  scrollContent: { flexGrow: 1 },
  // 넓은 화면(태블릿·웹)에서 버튼이 화면 끝까지 늘어나지 않게 폭을 묶는다
  content: { flex: 1, width: '100%', maxWidth: 400, alignSelf: 'center', alignItems: 'center', justifyContent: 'center', padding: 24 },
  hero: { alignItems: 'center', marginBottom: 48 },
  logo: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 44, color: CRAYON.ink, marginTop: 18 },
  tagline: { fontSize: 16, color: CRAYON.inkSub, textAlign: 'center', marginTop: 4 },
  buttons: { width: '100%', gap: 12 },
  button: { width: '100%', height: 54, borderRadius: 27, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.6 },
  /** 글자는 가운데, 회사 그림은 왼쪽에 붙인다(그림 폭이 글자 자리를 밀지 않게) */
  buttonRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%' },
  buttonIcon: { position: 'absolute', left: 22 },
  buttonText: { fontSize: 16, fontWeight: '700' },
  googleButton: { backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#DADCE0' },
  googleText: { color: '#3C4043' },
  kakaoButton: { backgroundColor: '#FEE500' },
  kakaoText: { color: '#3A1D1D' },
  appleButton: { backgroundColor: '#000000' },
  appleText: { color: '#FFFFFF' },
  errorBox: { marginTop: 16, width: '100%' },
  errorText: { fontSize: 14, color: CRAYON.danger, textAlign: 'center' },
  devSection: { width: '100%', marginTop: 24, padding: 16, borderRadius: 16, borderWidth: 1, borderStyle: 'dashed', borderColor: CRAYON.divider, gap: 12 },
  devLabel: { fontSize: 13, color: CRAYON.inkSub, textAlign: 'center' },
  devInput: { width: '100%', height: 44, borderWidth: 1, borderColor: CRAYON.divider, borderRadius: 12, paddingHorizontal: 12, fontSize: 16, color: CRAYON.ink, backgroundColor: CRAYON.card },
  devButton: { backgroundColor: CRAYON.envelopeFlap },
  devButtonText: { fontSize: 16, fontWeight: '700', color: CRAYON.ink },
  legal: { fontSize: 12, lineHeight: 18, color: CRAYON.inkSub, textAlign: 'center', marginTop: 32, paddingHorizontal: 16 },
});
