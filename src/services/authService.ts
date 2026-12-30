/**
 * Authentication service — adapter over Supabase Auth.
 *
 * All auth operations flow through here. Components never call Supabase directly.
 * If the backend changes (e.g. Firebase Auth), only this file needs to change.
 *
 * Supported providers (in login order per PRD):
 *  1. Google  — @react-native-google-signin/google-signin → Supabase signInWithIdToken
 *  2. Kakao   — Supabase OAuth redirect → expo-web-browser → PKCE code exchange
 *  3. Apple   — expo-apple-authentication → Supabase signInWithIdToken (iOS only)
 *
 * Environment variables required (see docs/escalations/[WAITING]ESCALATION-002.md):
 *  - EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID
 *  - EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID
 */

import { Platform, AppState } from 'react-native';
import { GoogleSignin, statusCodes } from '@react-native-google-signin/google-signin';
import { initializeKakaoSDK } from '@react-native-kakao/core';
import { login as kakaoNativeLogin } from '@react-native-kakao/user';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as WebBrowser from 'expo-web-browser';
import * as Linking from 'expo-linking';
import { getRandomBytes } from 'expo-crypto';
// 앱 매니페스트(assets/app.config)에 박힌 플러그인 설정을 런타임에 읽기 위해 사용.
// Kakao 네이티브 앱키를 env 없이도 얻는 폴백 경로다 — resolveKakaoNativeAppKey 참고.
import Constants from 'expo-constants';
// SDK54(expo-file-system 19)에서 readAsStringAsync/EncodingType 등 함수형 API가
// 'expo-file-system/legacy' 서브패스로 이동. 동작 동일 유지 위해 legacy 진입점 사용.
import * as FileSystem from 'expo-file-system/legacy';
import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { clearBootSnapshot } from '@/lib/bootSnapshot';
import { hasStoredSession, supabase, SUPABASE_URL, SUPABASE_ANON_KEY } from '@/lib/supabase';
import { logError } from '@/lib/errorLogger';
import { t } from '@/lib/i18n';
import { captureMessage } from '@/lib/sentry';
import { forgetLiveDrawingDevice } from '@/lib/liveDrawingDevice';
import { leaveLocation } from '@/lib/locationShare';
import { classifyProfileResponse, PROFILE_FETCH_TIMEOUT_MS, type ProfileLookup } from '@/lib/bootConnection';
import { releasePushToken } from './notificationService';
import type { UserRow } from '@/types';

// ─── Notification preferences types ──────────────────────────────────────────

/**
 * User-facing notification toggles stored in users.notification_preferences.
 * Separate from NotificationSettings (which controls server-side delivery).
 * Added in migration 006_notification_prefs.sql (TASK-501).
 */
export interface NotificationPreferences {
  /** Receive reminders before own events start. */
  event_reminder:  boolean;
  /** Receive push when a Space member adds/modifies an event. */
  space_activity:  boolean;
  /** Receive push when an event is shared to one of your Spaces. */
  event_share:     boolean;
}

/** Default preferences applied when no saved value exists. */
export const DEFAULT_NOTIFICATION_PREFERENCES: NotificationPreferences = {
  event_reminder: true,
  space_activity: true,
  event_share:    true,
};

// ─── Session types ────────────────────────────────────────────────────────────

/** Currently authenticated user session. */
export interface AuthSession {
  userId: string;
  email: string | null;
  accessToken: string;
  refreshToken: string;
  expiresAt: Date;
}

/** Result of a sign-in operation. */
export interface SignInResult {
  session: AuthSession;
  user: UserRow;
  /** True on the very first sign-in (triggers onboarding flow). */
  isNewUser: boolean;
}

// ─── Google Sign In setup ─────────────────────────────────────────────────────

/**
 * GoogleSignin.configure() must be called once before any Google auth operations.
 * Called at module load so it's ready before the login screen renders.
 * Keys come from .env — see ESCALATION-002 for acquisition instructions.
 *
 * Wrapped in Platform.OS !== 'web' because:
 *  - @react-native-google-signin/google-signin has no web support
 *  - Calling configure() in a browser context would crash
 *  - Web sign-in uses supabase.auth.signInWithOAuth instead (see signInWithGoogle)
 *
 * See: docs/escalations/NOTIFY-TASK204-WEB-IMPORT.md
 */
// ─── Kakao native SDK bootstrap ───────────────────────────────────────────────

/**
 * Whether initializeKakaoSDK() actually ran with a real app key.
 *
 * MUST be checked before calling any @react-native-kakao API. When the SDK was
 * never initialised, Kakao throws UninitializedPropertyAccessException
 * ("lateinit property hosts") from a native main-thread Handler. That exception
 * reaches Android's UncaughtExceptionHandler and **kills the app** — a JS
 * try/catch around the login call cannot intercept it, so the only defence is
 * to never make the call at all.
 *
 * Observed in production: Sentry SYNKLINK-19, Android 1.4.2 / vc22 (2026-08-16).
 */
let kakaoSdkInitialized = false;

/** 카카오 SDK 를 불러도 되는 상태인가 — 다른 카카오 기능(초대 카드)도 부르기 전에 확인한다 */
export function isKakaoSdkReady(): boolean {
  return kakaoSdkInitialized;
}

/**
 * Resolve the Kakao native app key from the two places it can live.
 *
 *  1. EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY — inlined at build time by
 *     babel-preset-expo's inline-env-vars plugin.
 *  2. The @react-native-kakao/core plugin options in the app manifest — the
 *     value the *native* side was configured with. It is embedded into the
 *     binary as assets/app.config and surfaced through expo-constants.
 *
 * Why the fallback exists (2026-08-19): EAS resolves EXPO_PUBLIC_* from the EAS
 * environment named in eas.json (environment: "production"), NOT from the local
 * .env file. The key was added to .env on 2026-08-15 but never to the EAS
 * environment, so the Android store build shipped with it undefined — the SDK
 * was never initialised and every Kakao login crashed the app. iOS was fine
 * because fastlane builds do read .env.
 *
 * Reading the plugin options makes JS and native share one source of truth, so
 * a missing env var can no longer silently disable login.
 *
 * @returns The Kakao native app key, or null when neither source provides one.
 */
function resolveKakaoNativeAppKey(): string | null {
  const fromEnv = process.env.EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY;
  if (fromEnv) return fromEnv;

  // plugins entries are either "name" or ["name", options] — only the latter
  // can carry the key.
  const plugins = Constants.expoConfig?.plugins ?? [];
  for (const entry of plugins) {
    if (!Array.isArray(entry) || entry[0] !== '@react-native-kakao/core') continue;
    const options = entry[1] as { nativeAppKey?: string } | undefined;
    if (options?.nativeAppKey) return options.nativeAppKey;
  }
  return null;
}

if (Platform.OS !== 'web') {
  GoogleSignin.configure({
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
    // offlineAccess: true allows getting a serverAuthCode if needed later
    offlineAccess: true,
  });

  // Kakao native SDK — same "configure once at module load" pattern as Google.
  //
  // Why native SDK (2026-08-15): the previous web-OAuth flow had a 0% success rate.
  // Sentry showed 34 failures / 11 users, all ending in `type=cancel` after the user
  // spent up to 3 minutes typing in the Kakao web login form. Opening kauth.kakao.com
  // in a webview forces users to type their Kakao *account* password, which most
  // KakaoTalk users don't remember. The native SDK hands off to the KakaoTalk app
  // instead. See docs/plans/2026-08-15-kakao-native-sdk.md.
  //
  // initializeKakaoSDK is declared async but only forwards to a synchronous
  // native call, so the SDK is usable as soon as this returns — hence setting
  // the flag eagerly. A rejection means the native module is missing entirely,
  // in which case we mark Kakao unusable again rather than crash later.
  // A failure here must not break Google/Apple sign-in, so it is only logged.
  const kakaoNativeAppKey = resolveKakaoNativeAppKey();
  if (kakaoNativeAppKey) {
    kakaoSdkInitialized = true;
    initializeKakaoSDK(kakaoNativeAppKey).catch((error: unknown) => {
      kakaoSdkInitialized = false;
      void logError({ context: 'auth.kakao.sdk-init', error });
    });
  } else {
    // No key anywhere: disable Kakao login instead of letting the first tap
    // take the whole app down. See resolveKakaoNativeAppKey for how we got here.
    void logError({
      context: 'auth.kakao.sdk-key-missing',
      error:   new Error('Kakao native app key missing from both env and app config'),
    });
  }
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Sign in with Google.
 *
 * Flow:
 *  1. GoogleSignin.signIn() — shows native Google account picker
 *  2. Extract ID token from result
 *  3. supabase.auth.signInWithIdToken({ provider: 'google', token })
 *  4. Fetch UserRow from public.users (created by handle_new_user trigger)
 *
 * @throws Error with message 'cancelled' if user dismisses the picker
 * @throws Error with code statusCodes.PLAY_SERVICES_NOT_AVAILABLE on Android
 */
export async function signInWithGoogle(): Promise<SignInResult> {
  // Web: use Supabase OAuth redirect instead of native Google SDK
  if (Platform.OS === 'web') {
    const origin = (globalThis as typeof globalThis & { location?: { origin?: string } }).location?.origin ?? '';
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${origin}/auth/callback` },
    });
    if (error) throw error;
    // Redirect happens — this point is not reached
    return {} as SignInResult;
  }

  // Native: 클라이언트 무관한 Google ID 토큰을 획득한 뒤 전역 세션으로 교환.
  // (acquireGoogleIdToken 은 통합 로그인의 B 계정 로그인에서도 재사용된다.)
  const idToken = await acquireGoogleIdToken();

  // Exchange Google ID token for Supabase session
  const { data, error } = await supabase.auth.signInWithIdToken({
    provider: 'google',
    token: idToken,
  });

  if (error) {
    // Google ID token → Supabase 세션 교환 실패. 사용자/토큰 정보는 민감해서 제외
    await logError({ context: 'auth.google.exchange', error });
    throw error;
  }
  if (!data.session) {
    const err = new Error('세션을 생성하지 못했습니다.');
    await logError({ context: 'auth.google.no-session', error: err });
    throw err;
  }

  return buildSignInResult(data.session);
}

/**
 * Sign in with Kakao — custom OAuth via our own Edge Function.
 *
 * Why bypass Supabase's built-in Kakao provider?
 *  Supabase's Kakao integration requires a Client Secret, but our Kakao app
 *  is configured with "Client Secret: Disabled" (the simpler and more common
 *  setup). Every login attempt through Supabase fails with `invalid_client`.
 *  So we handle the whole OAuth dance ourselves and only use Supabase to mint
 *  the final session.
 *
 * Flow:
 *  1. Build the Kakao authorize URL directly (client_id = REST API key).
 *  2. WebBrowser.openAuthSessionAsync(authUrl, redirectUri)
 *     → opens Kakao login, waits for redirect back with ?code=...
 *  3. Extract the `code` param from the redirect URL.
 *  4. POST { code, redirect_uri } to our `kakao-auth` Edge Function.
 *     → Function exchanges the code, upserts a Supabase auth user,
 *       returns `{ email, password }`.
 *  5. supabase.auth.signInWithPassword({ email, password }) to create a session.
 *  6. buildSignInResult → { session, user, isNewUser }.
 *
 * 2026-10-13 (보안 3-B5): 앱은 kakao-auth 에 v=2 신호를 보내고 1회용 로그인 토큰을 받아
 *  verifyOtp 로 세션을 만든다(signInWithKakaoCredential). 서버가 옛 형식(email·password)으로
 *  답하면 그대로 signInWithPassword — 서버 배포 전후 어느 쪽에서도 동작한다.
 *  웹은 이 탭이 로그인을 시작했다는 1회용 확인값(n)을 sessionStorage 에 두고, /auth/callback 이
 *  그 값이 일치할 때만 토큰을 받아들인다(completeKakaoWebSignIn) — 남이 만든 링크로 로그인되지 않게.
 *
 * Environment variables:
 *  - EXPO_PUBLIC_KAKAO_REST_API_KEY — REST API key from Kakao Developer Console
 *  - EXPO_PUBLIC_SUPABASE_URL       — base URL for invoking the Edge Function
 *
 * Redirect URIs that must be registered in the Kakao Developer Console:
 *  - synclink://auth/callback                     (native iOS/Android app)
 *  - http://localhost:8081/auth/callback          (web dev)
 *  - https://<prod-domain>/auth/callback          (web prod)
 *
 * @throws Error with message 'cancelled' if user closes the browser.
 * @throws Error with descriptive message on any Edge Function / token failure.
 */
export async function signInWithKakao(): Promise<SignInResult> {
  // On web we use a full-page navigation (window.location.assign) instead of
  // WebBrowser.openAuthSessionAsync — popup-based OAuth from Kakao breaks under
  // cross-origin/popup-blocker rules in Safari and Chrome strict mode, and the
  // session would be lost when the popup closes. The /auth/callback route then
  // finalises the sign-in with the one-time token_hash Edge delivered (2026-10-13, 보안 3-B5).
  if (Platform.OS === 'web') {
    const origin = (globalThis as typeof globalThis & { location?: { origin?: string } })
      .location?.origin;
    const appReturn = origin ? `${origin}/auth/callback` : Linking.createURL('/auth/callback');
    // v=2 → 1회용 토큰으로 응답 · n → 이 탭이 시작한 로그인인지 콜백에서 대조할 확인값
    const nonce = startKakaoWebNonce();
    const win = (globalThis as typeof globalThis & { location?: { assign: (u: string) => void } });
    win.location?.assign(buildKakaoAuthUrl(`${appReturn}?v=2&n=${nonce}`));
    // The page is leaving — nothing else to do here.
    return {} as SignInResult;
  }

  // Native: 클라이언트 무관한 Kakao 자격(1회용 토큰 또는 옛 email/password)을 획득해 전역 세션을 생성.
  // (acquireKakaoCredentials 은 통합 로그인의 B 계정 로그인에서도 재사용된다.)
  const credential = await acquireKakaoCredentials();

  // ── Exchange the credential for a real Supabase session ────────
  // 자격은 어디에도 저장하지 않는다 — 세션 토큰으로 바로 바꾸고 버린다.
  const { data, error } = await signInWithKakaoCredential(supabase, credential);
  if (error) {
    // 1회용 토큰 만료·재사용 / 옛 경로의 비밀번호 불일치 등
    await logError({ context: `auth.kakao.signin-${credential.kind}`, error });
    throw error;
  }
  if (!data.session) {
    const err = new Error('세션을 생성하지 못했습니다.');
    await logError({ context: 'auth.kakao.no-session', error: err });
    throw err;
  }

  return buildSignInResult(data.session);
}

/**
 * Extract a query-string parameter value from a URL-like string.
 *
 * Works for both web URLs (`https://...?code=...`) and custom-scheme deep
 * links (`synclink://auth/callback?code=...`). Using the native `URL`
 * constructor would fail on some React Native hosts for non-standard
 * schemes, so we do a lightweight manual parse.
 *
 * @param url   - The full redirect URL returned by WebBrowser
 * @param key   - Query-string key to look up
 * @returns The raw (URL-decoded) value, or null if not present.
 */
function extractQueryParam(url: string, key: string): string | null {
  const qIdx = url.indexOf('?');
  if (qIdx === -1) return null;
  // Drop anything after a `#` fragment — we only care about the query string.
  const hashIdx = url.indexOf('#', qIdx);
  const query = url.slice(qIdx + 1, hashIdx === -1 ? undefined : hashIdx);
  const params = new URLSearchParams(query);
  return params.get(key);
}

/**
 * Sign in with Apple Sign In.
 * iOS only — not available on Android (expo-apple-authentication throws on Android).
 *
 * Flow:
 *  1. AppleAuthentication.signInAsync() — shows native Apple ID sheet
 *  2. Extract identity token from credential
 *  3. supabase.auth.signInWithIdToken({ provider: 'apple', token })
 *
 * Note: Apple only provides email/name on the FIRST sign-in.
 * Subsequent sign-ins only provide the user sub (stable identifier).
 *
 * @throws Error with message 'cancelled' if user dismisses the sheet (ERR_REQUEST_CANCELED)
 */
export async function signInWithApple(): Promise<SignInResult> {
  // Web: use Supabase OAuth redirect instead of native Apple Authentication
  if (Platform.OS === 'web') {
    const origin = (globalThis as typeof globalThis & { location?: { origin?: string } }).location?.origin ?? '';
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'apple',
      options: { redirectTo: `${origin}/auth/callback` },
    });
    if (error) throw error;
    // Redirect happens — this point is not reached
    return {} as SignInResult;
  }

  // v1.2.9 — Android: expo-apple-authentication 미지원. Supabase OAuth +
  // expo-web-browser 의 openAuthSessionAsync 로 in-app browser 흐름.
  // (iOS 와 흐름 다름 — iOS 는 native sheet, Android 는 web redirect.)
  if (Platform.OS === 'android') {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const WebBrowser = require('expo-web-browser');
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const Linking = require('expo-linking');
    const redirectTo = Linking.createURL('/auth/callback');
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: 'apple',
      options: { redirectTo, skipBrowserRedirect: true },
    });
    if (error) throw error;
    if (!data?.url) throw new Error('Apple OAuth URL 생성 실패');

    const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
    if (result.type !== 'success' || !result.url) {
      throw new Error('cancelled');
    }
    // 이 앱은 PKCE 방식이라 주소에 토큰이 아니라 1회용 code 가 온다 → 세션으로 바꾼다.
    // (전에는 «#access_token=…» 을 찾아서 Android 의 Apple 로그인이 늘 실패했다)
    const errParam = extractQueryParam(result.url, 'error_description') ?? extractQueryParam(result.url, 'error');
    const code = extractQueryParam(result.url, 'code');
    if (!code) {
      const err = new Error(t('auth.login.error'));
      await logError({ context: 'auth.apple.android-callback', error: err, details: { reason: errParam } });
      throw err;
    }
    const { data: sessData, error: sessErr } = await supabase.auth.exchangeCodeForSession(code);
    if (sessErr) throw sessErr;
    if (!sessData.session) throw new Error('세션 생성 실패');
    return buildSignInResult(sessData.session);
  }

  // iOS native: 클라이언트 무관한 Apple identity 토큰을 획득해 전역 세션을 생성.
  // (acquireAppleIdentityToken 은 통합 로그인의 B 계정 로그인에서도 재사용된다.)
  const { identityToken, name } = await acquireAppleIdentityToken();

  // Exchange Apple identity token for Supabase session
  const { data, error } = await supabase.auth.signInWithIdToken({
    provider: 'apple',
    token: identityToken,
  });

  if (error) {
    await logError({ context: 'auth.apple.exchange', error });
    throw error;
  }
  if (!data.session) {
    const err = new Error('세션을 생성하지 못했습니다.');
    await logError({ context: 'auth.apple.no-session', error: err });
    throw err;
  }
  if (name) await saveAppleName(data.session, name);

  return buildSignInResult(data.session);
}

/**
 * Link an additional OAuth identity (Google/Kakao/Apple) to the current user.
 *
 * ADR-010 / ISSUE-014: Multi-provider account linking.
 * The current user must be signed in. After successful link, signing in with
 * the linked provider in the future will resolve to the same Supabase user
 * (no duplicate account).
 *
 * Throws on:
 *  - No active session (call signIn* first)
 *  - Provider already linked to another user (Supabase rejects)
 *  - User cancels OAuth flow
 *
 * @param provider 'google' | 'kakao' | 'apple'
 */
export async function linkProvider(provider: 'google' | 'kakao' | 'apple'): Promise<void> {
  const session = await getSession();
  if (!session) {
    throw new Error('linkProvider: 먼저 로그인해야 합니다');
  }

  // Web: linkIdentity 가 직접 full-page redirect 하므로 호출만 하면 된다.
  if (Platform.OS === 'web') {
    const { error } = await supabase.auth.linkIdentity({ provider: provider as 'google' | 'apple' | 'kakao' });
    if (error) throw error;
    return;
  }

  // Native(RN): linkIdentity 는 OAuth URL 만 돌려주고 브라우저를 자동으로 열지
  // 않는다(window 없음). 일반 OAuth 로그인과 동일하게 skipBrowserRedirect 로 URL 을
  // 받아 WebBrowser 로 직접 열고, 돌아온 콜백의 PKCE code 를 exchangeCodeForSession
  // 으로 교환해 연동을 완료한다. (이전엔 linkIdentity 만 호출 → RN 에서 아무 일도
  // 일어나지 않아 "통합 로그인 안 됨" — 2026-06-05 수정.)
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Linking = require('expo-linking');
  const redirectTo = Linking.createURL('/auth/callback');
  const { data, error } = await supabase.auth.linkIdentity({
    provider: provider as 'google' | 'apple' | 'kakao',
    options: { redirectTo, skipBrowserRedirect: true },
  });
  if (error) throw error;
  if (!data?.url) throw new Error('연동 OAuth URL 을 생성하지 못했습니다.');

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo, { showInRecents: false });
  if (result.type !== 'success' || !result.url) {
    throw new Error('cancelled');
  }
  const errParam = extractQueryParam(result.url, 'error_description') ?? extractQueryParam(result.url, 'error');
  if (errParam) throw new Error(`연동 오류: ${decodeURIComponent(errParam)}`);
  const code = extractQueryParam(result.url, 'code');
  if (!code) throw new Error('연동 코드를 받지 못했습니다.');
  const { error: exErr } = await supabase.auth.exchangeCodeForSession(code);
  if (exErr) throw exErr;
}

/**
 * List the OAuth identities currently linked to the user (for the My-tab UI).
 * Returns provider keys like ['google', 'kakao'].
 */
export async function getLinkedProviders(): Promise<string[]> {
  const { data, error } = await supabase.auth.getUserIdentities();
  if (error) throw error;
  return (data?.identities ?? []).map((i) => i.provider);
}

/**
 * 계정 통합 후보 (Phase B / ADR-010).
 *
 * 현재 로그인 사용자와 "동일 이메일"을 가진 다른 계정. 서버 RPC
 * `get_account_merge_candidates` 가 호출자 본인 이메일 기준으로만 탐지하므로
 * 타인 계정 노출 위험이 없다 (마이그레이션 055).
 *
 * - plan='pro' 인 후보가 있으면 그 계정을 primary 로 추천 (구독 보존).
 * - 이메일이 없는 계정(카카오 등)은 후보가 비어 있을 수 있음.
 */
export interface MergeCandidate {
  user_id: string;
  email: string;
  nickname: string;
  plan: 'free' | 'pro';
  created_at: string;
}

export async function getAccountMergeCandidates(): Promise<MergeCandidate[]> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).rpc('get_account_merge_candidates');
  if (error) throw error;
  return (data ?? []) as MergeCandidate[];
}

/** 병합 시 겹치는 일정 처리 정책. */
export type MergeConflictPolicy = 'keep_both' | 'dedupe';

export interface MergeConflictPreview {
  /** 겹치는(start_at+title 동일) 일정 수. */
  conflicts: number;
  /** secondary 전체 일정 수. */
  secondary_total: number;
}

export interface MergeResult {
  success: boolean;
  moved_events?: number;
  /** dedupe 정책에서 삭제된 secondary 일정 수. */
  deduped?: number;
  /** 양쪽 모두 Pro 였음 — 이중 결제 가능성 경고. */
  both_pro?: boolean;
}

/**
 * 병합 전 겹치는 일정 미리보기 (Phase C+). 사용자에게 충돌 처리를 묻기 위함.
 * 서버 RPC `get_merge_conflicts` 가 본인+동일이메일만 허용.
 */
export async function getMergeConflicts(
  primary: string,
  secondary: string,
): Promise<MergeConflictPreview> {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data, error } = await (supabase as any).rpc('get_merge_conflicts', {
    p_primary: primary,
    p_secondary: secondary,
  });
  if (error) throw error;
  return (data ?? { conflicts: 0, secondary_total: 0 }) as MergeConflictPreview;
}

/**
 * 두 계정을 병합 (Phase C). secondary 의 데이터를 primary 로 이전 후 secondary 삭제.
 *
 * primary 는 **Pro 계정 또는 유지할 계정**이어야 한다 (서버가 Pro 유실을 거부).
 * Edge Function `account-merge-execute` 가 RPC + auth.users 삭제를 처리.
 *
 * @param primary  유지될 계정 UUID (Pro 우선)
 * @param secondary 흡수되어 삭제될 계정 UUID
 * @param conflictPolicy 겹치는 일정 처리 ('keep_both' 둘 다 | 'dedupe' 중복 제거). 기본 keep_both.
 */
export async function mergeAccount(
  primary: string,
  secondary: string,
  conflictPolicy: MergeConflictPolicy = 'keep_both',
): Promise<MergeResult> {
  const { data, error } = await supabase.functions.invoke('account-merge-execute', {
    body: { primary, secondary, conflictPolicy },
  });
  if (error) throw error;
  if (!data?.success) throw new Error(data?.error ?? '계정 병합에 실패했습니다.');
  return data as MergeResult;
}

// ─── 통합 로그인 (재로그인 기반 단일계정 병합) ────────────────────────────────
//
// 사용자가 A 로그인 상태에서 [통합 로그인]으로 다른 내 계정 B 에 재로그인하면,
// B 의 토큰을 확보해 서버(account-merge-bytoken)에 A·B 두 토큰을 넘긴다. 서버가
// 두 토큰을 각각 검증(본인 2계정)한 뒤 단일 계정으로 병합한다.
//
// 핵심: B 로그인은 전역 supabase 세션을 건드리면 안 된다(A 세션 유지). 그래서
// persistSession:false 인 ephemeral 클라이언트로 B 를 로그인해 토큰만 추출한다.
// native 토큰 획득부(Google/Apple/Kakao)는 평소 로그인과 동일 헬퍼를 재사용한다.

/** 통합 로그인에서 지원하는 B 계정 로그인 방식. */
export type MergeLoginMethod = 'google' | 'apple' | 'kakao' | 'email';

/** B 로그인 결과 — 전역 세션을 바꾸지 않고 토큰만 보관. */
export interface SecondarySession {
  userId: string;
  email: string | null;
  accessToken: string;
  refreshToken: string;
}

/** 통합 미리보기 결과(dryRun). 확인 모달에 표시할 건수/메타. */
export interface MergePreviewResult {
  success: true;
  dryRun: true;
  /** 유지될 계정(Pro 우선). */
  primary: string;
  /** 흡수되어 삭제될 계정. */
  secondary: string;
  /** primary 가 현재 세션(A)인지 — false 면 통합 후 B 세션으로 전환 필요. */
  primaryIsCurrent: boolean;
  /** 겹치는(같은 start_at+title) 일정 수. */
  conflicts: number;
  secondary_events: number;
  secondary_todos: number;
  secondary_cats: number;
  primary_email: string;
  secondary_email: string;
  primary_plan: string;
  secondary_plan: string;
}

/** 통합 실행 결과. */
export interface MergeExecuteResult {
  success: true;
  primary: string;
  secondary: string;
  primaryIsCurrent: boolean;
  moved_events?: number;
  moved_idents?: number;
  deduped?: number;
  /** 양쪽 모두 Pro 였음 — 중복 구독 경고. */
  both_pro?: boolean;
}

/**
 * 전역 supabase 와 분리된 ephemeral(휘발성) 클라이언트.
 *
 * persistSession:false → AsyncStorage 의 A 세션을 절대 덮어쓰지 않는다.
 * autoRefreshToken:false → 단발성 사용이라 백그라운드 갱신 타이머가 필요 없다.
 */
function createEphemeralClient(): SupabaseClient {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

/**
 * B 계정에 로그인해 토큰만 확보한다 (전역 A 세션 무손상).
 *
 * @param method 'google' | 'apple' | 'kakao' | 'email'
 * @param creds  email 방식일 때 { email, password }
 * @throws Error('cancelled') 사용자가 로그인 취소
 */
export async function loginSecondaryAccount(
  method: MergeLoginMethod,
  creds?: { email: string; password: string },
): Promise<SecondarySession> {
  if (Platform.OS === 'web') {
    throw new Error('통합 로그인은 앱에서만 지원됩니다.');
  }
  const ephemeral = createEphemeralClient();
  let session: Session | null = null;

  switch (method) {
    case 'google': {
      // forceAccountChooser=true → 캐시된 A 구글 계정을 비워 B 선택을 강제.
      const idToken = await acquireGoogleIdToken(true);
      const { data, error } = await ephemeral.auth.signInWithIdToken({ provider: 'google', token: idToken });
      if (error) throw error;
      session = data.session;
      break;
    }
    case 'apple': {
      if (Platform.OS !== 'ios') throw new Error('Apple 통합 로그인은 iOS에서만 지원됩니다.');
      const { identityToken: token } = await acquireAppleIdentityToken();
      const { data, error } = await ephemeral.auth.signInWithIdToken({ provider: 'apple', token });
      if (error) throw error;
      session = data.session;
      break;
    }
    case 'kakao': {
      const credential = await acquireKakaoCredentials();
      const { data, error } = await signInWithKakaoCredential(ephemeral, credential);
      if (error) throw error;
      session = data.session;
      break;
    }
    case 'email': {
      if (!creds?.email || !creds.password) throw new Error('이메일과 비밀번호를 입력해주세요.');
      const { data, error } = await ephemeral.auth.signInWithPassword({
        email: creds.email.trim(),
        password: creds.password,
      });
      if (error) throw error;
      session = data.session;
      break;
    }
  }

  if (!session) throw new Error('통합할 계정 로그인에 실패했습니다.');
  return {
    userId: session.user.id,
    email: session.user.email ?? null,
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
  };
}

/**
 * account-merge-bytoken Edge 호출 공통부.
 * 현재 세션(A) 토큰 + B 토큰을 전달. 비-2xx 응답이면 서버의 JSON 에러 메시지를
 * 최대한 추출해 사용자에게 보여준다(supabase-js 는 기본적으로 generic 메시지만 줌).
 */
async function invokeMergeByToken(
  body: { bToken: string; dryRun?: boolean; policy?: MergeConflictPolicy },
): Promise<Record<string, unknown>> {
  const session = await getSession();
  if (!session) throw new Error('현재 로그인이 필요합니다. 다시 로그인해주세요.');

  // ⚠️ refreshSession() 을 호출하지 않는다 — refresh 가 실패하면 supabase-js 가 현재
  //    세션을 sign-out 시켜 사용자가 통째로 로그아웃됐다(Kakao 통합 중 토큰 회전으로
  //    refresh 실패 → "로그아웃 + 통합 실패", 2026-06-06 실측). aToken 이 만료된 경우엔
  //    Edge 가 "현재 계정 인증이 만료" 로 응답(로그아웃 아님)하는 편이 훨씬 안전하다.
  const { data, error } = await supabase.functions.invoke('account-merge-bytoken', {
    body: { aToken: session.accessToken, ...body },
  });

  if (error) {
    // FunctionsHttpError 는 원본 Response 를 .context 로 노출 → 서버 JSON 메시지 추출.
    let serverMsg: string | undefined;
    let sameAccount = false;
    const ctx = (error as { context?: unknown }).context;
    if (ctx && typeof (ctx as Response).json === 'function') {
      try {
        const parsed = (await (ctx as Response).json()) as { error?: string; sameAccount?: boolean };
        serverMsg = parsed?.error;
        sameAccount = parsed?.sameAccount === true;
      } catch {
        /* 본문이 JSON 이 아님 — generic 메시지로 폴백 */
      }
    }
    const e = new Error(serverMsg ?? error.message ?? '통합에 실패했습니다.') as Error & { sameAccount?: boolean };
    if (sameAccount) e.sameAccount = true;
    throw e;
  }
  if (!data?.success) throw new Error(data?.error ?? '통합에 실패했습니다.');
  return data as Record<string, unknown>;
}

/**
 * 통합 미리보기 (dryRun). B 계정 데이터 건수 + 겹침 수 + primary 결정 결과를 반환.
 * 실제 변경은 일어나지 않는다.
 */
export async function previewMergeByToken(bAccessToken: string): Promise<MergePreviewResult> {
  return (await invokeMergeByToken({ bToken: bAccessToken, dryRun: true })) as unknown as MergePreviewResult;
}

/**
 * 통합 실행. secondary 데이터+identity 를 primary 로 이전하고 secondary 를 삭제한다.
 * @param policy 겹치는 일정 처리 ('keep_both' 둘 다 | 'dedupe' 중복 제거).
 */
export async function executeMergeByToken(
  bAccessToken: string,
  policy: MergeConflictPolicy = 'keep_both',
): Promise<MergeExecuteResult> {
  return (await invokeMergeByToken({ bToken: bAccessToken, dryRun: false, policy })) as unknown as MergeExecuteResult;
}

/**
 * 전역 세션을 주어진 토큰으로 교체한다. 통합 후 primary 가 B(현재 세션 아님)일 때,
 * A 가 삭제되었으므로 primary(B) 세션으로 전환하는 데 사용한다.
 */
export async function setActiveSession(accessToken: string, refreshToken: string): Promise<void> {
  const { error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken });
  if (error) throw error;
}

// ─── Native token acquisition (평소 로그인 + 통합 로그인 공용) ─────────────────

/**
 * Google native ID 토큰 획득 (어떤 Supabase 클라이언트와도 무관).
 * @param forceAccountChooser true 면 캐시된 계정을 비워 계정 선택 화면을 강제(B 로그인용).
 */
async function acquireGoogleIdToken(forceAccountChooser = false): Promise<string> {
  if (Platform.OS === 'web') {
    throw new Error('Google 네이티브 로그인은 앱에서만 지원됩니다.');
  }

  /*
   * 🔴 iOS 네이티브 크래시 방어 — 2026-08-30, Sentry SYNKLINK-1B.
   *
   * `GIDSignIn` 은 로그인 모달을 띄울 presentingViewController 를 스스로 찾는데,
   * 앱이 활성 상태가 아니면 그게 nil 이라
   *   NSInvalidArgumentException: |presentingViewController| must be set.
   * 로 **앱이 그 자리에서 죽는다**(fatal). 실제로 1.4.8+175 에서 한 번 잡혔고,
   * 사용자는 로그인 화면까지 왔다가 그대로 이탈했다(퍼널 login_view → signed_in 없음).
   *
   * 이건 Objective-C 예외라 **JS try/catch 로는 잡을 수 없다.** 카카오 SDK 에서도
   * 같은 교훈을 얻었다(초기화 전 호출을 막는 것이 유일한 방어였다).
   * 그러므로 여기서 **호출 자체를 막는다.**
   *
   * 차단됐다는 사실은 Sentry 로 남긴다 — 이 방어가 실제로 발동하는 상황이
   * 있는지 알아야 다음 판단(라이브러리 업그레이드 등)을 사실 위에서 할 수 있다.
   *
   * 🔴 조건이 `!== 'active'` 가 **아니라** "명확히 비활성일 때"인 이유:
   *    `AppState.currentState` 는 앱이 막 뜬 직후 'unknown' 이거나 null 일 수 있다.
   *    `!== 'active'` 로 막았더니 **멀쩡한 로그인까지 차단돼 기존 테스트 12건이
   *    전부 깨졌다**(2026-08-30). 방어 코드가 정상 동작을 막으면 크래시보다 나쁘다.
   *    막아야 하는 건 화면이 확실히 없는 상태(background/inactive)뿐이다.
   */
  const appState = AppState.currentState;
  if (Platform.OS === 'ios' && (appState === 'background' || appState === 'inactive')) {
    captureMessage('auth.google.blocked-inactive', 'warning');
    throw new Error('앱이 활성화된 뒤 다시 시도해 주세요.');
  }

  // Ensure Google Play Services are available (Android only; no-op on iOS)
  await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });

  // 통합 로그인(B): A 의 캐시 계정을 비워 다른 계정을 선택하도록 한다.
  if (forceAccountChooser) {
    try { await GoogleSignin.signOut(); } catch { /* 로그인된 적 없으면 무시 */ }
  }

  let idToken: string | null = null;
  try {
    const userInfo = await GoogleSignin.signIn();
    // v13+ returns { type, data: { idToken } }; older returns { idToken } — handle both.
    idToken = (userInfo as any)?.idToken
      ?? (userInfo as any)?.data?.idToken
      ?? null;
    if (!idToken) {
      const type = (userInfo as any)?.type;
      if (type === 'cancelled' || type === 'noSavedCredentialFound') {
        throw new Error('cancelled');
      }
      throw new Error('Google ID 토큰을 받지 못했습니다. 다시 시도해 주세요.');
    }
  } catch (err: unknown) {
    if (isStatusCodeError(err, statusCodes.SIGN_IN_CANCELLED)) {
      throw new Error('cancelled');
    }
    if (isStatusCodeError(err, statusCodes.IN_PROGRESS)) {
      throw new Error('Google 로그인이 이미 진행 중입니다.');
    }
    if (isStatusCodeError(err, statusCodes.PLAY_SERVICES_NOT_AVAILABLE)) {
      // iOS 빌드 string scan 회피 위해 외부 스토어명 제외 (Apple Guideline 2.3.10).
      throw new Error('Google 로그인 서비스를 사용할 수 없습니다. 기기 설정을 확인해 주세요.');
    }
    if (isStatusCodeError(err, 10 /* DEVELOPER_ERROR */)) {
      throw new Error('Google 로그인 설정 오류입니다. (DEVELOPER_ERROR: 번들 ID 불일치 — Google Cloud Console에서 io.synclink.app으로 iOS 클라이언트를 재생성하세요)');
    }
    throw err;
  }
  return idToken;
}

/** 가입한 지 이만큼 안 됐으면 방금 가입한 것으로 본다(ms) */
const JUST_JOINED_MS = 5 * 60 * 1000;

/**
 * Apple 이 처음 한 번만 알려 주는 이름을 내 이름으로 저장한다. 안 하면 이메일 앞부분이 상대에게 보인다.
 * 방금 가입한 사람만 — Apple 연결을 풀었다 다시 한 사람이 앱에서 고친 이름은 덮지 않는다.
 * 실패해도 로그인은 계속한다(이름은 «내 정보»에서 고칠 수 있다).
 *
 * @param session - 방금 만든 세션
 * @param name    - Apple 이 준 이름
 */
async function saveAppleName(session: Session, name: string): Promise<void> {
  if (Date.now() - Date.parse(session.user.created_at) > JUST_JOINED_MS) return;
  try {
    await updateProfile({ nickname: name });
    // 로그인 정보에도 적는다 — 이때 나는 USER_UPDATED 신호로 앱이 프로필을 다시 읽어 새 이름이 바로 보인다
    await supabase.auth.updateUser({ data: { full_name: name } });
  } catch (error) {
    void logError({ context: 'auth.apple.name', error });
  }
}

/**
 * Apple 이름 조각을 한 줄로. 한글·한자·가나 이름은 «성+이름» 붙여서, 그 밖은 «이름 성».
 * @returns 20자까지(앱의 이름 칸과 같다). 이름을 안 줬으면 null
 */
function appleDisplayName(fullName: AppleAuthentication.AppleAuthenticationFullName | null | undefined): string | null {
  const given = fullName?.givenName?.trim() ?? '';
  const family = fullName?.familyName?.trim() ?? '';
  const cjk = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7a3]/.test(given + family);
  return (cjk ? family + given : `${given} ${family}`.trim()).slice(0, 20) || null;
}

/** Apple identity 토큰과 이름(첫 로그인 때만 온다) 획득 (iOS native). */
async function acquireAppleIdentityToken(): Promise<{ identityToken: string; name: string | null }> {
  const credential = await AppleAuthentication.signInAsync({
    requestedScopes: [
      AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
      AppleAuthentication.AppleAuthenticationScope.EMAIL,
    ],
  });
  const { identityToken } = credential;
  if (!identityToken) {
    throw new Error('Apple ID 토큰을 받지 못했습니다. 다시 시도해 주세요.');
  }
  return { identityToken, name: appleDisplayName(credential.fullName) };
}

/**
 * Kakao authorize URL 빌드. redirect_uri = 우리 Edge(kakao-auth), state = appReturn.
 */
function buildKakaoAuthUrl(appReturn: string): string {
  const kakaoRestApiKey = process.env.EXPO_PUBLIC_KAKAO_REST_API_KEY;
  if (!kakaoRestApiKey) {
    throw new Error('Kakao 로그인 설정이 누락되었습니다. (EXPO_PUBLIC_KAKAO_REST_API_KEY 미설정)');
  }
  if (!SUPABASE_URL) {
    throw new Error('Supabase 설정이 누락되었습니다.');
  }
  // Kakao requires HTTPS redirect_uri (no custom schemes). Our Edge is the
  // redirect target; it processes the code then HTML-redirects back to appReturn.
  const edgeFunctionUrl = `${SUPABASE_URL}/functions/v1/kakao-auth`;
  return (
    'https://kauth.kakao.com/oauth/authorize' +
    `?client_id=${encodeURIComponent(kakaoRestApiKey)}` +
    `&redirect_uri=${encodeURIComponent(edgeFunctionUrl)}` +
    `&state=${encodeURIComponent(appReturn)}` +
    '&response_type=code'
  );
}

/**
 * Kakao SDK 가 reject 한 에러에서 네이티브 실패 코드를 꺼낸다.
 *
 * @react-native-kakao 는 양 플랫폼 모두 Promise reject 의 첫 인자(JS 의
 * `error.code`)에 카카오 SDK 의 실패 사유 이름을 그대로 싣는다.
 *   - iOS     : RNCKakaoUtil.reject  -> "\(ClientFailureReason)"
 *   - Android : Promise.rejectWith   -> ClientError.reason.name
 * 그래서 로케일마다 달라지는 message 문자열이 아니라 이 code 로 분기해야 한다.
 *
 * @param error kakaoNativeLogin() 이 reject 한 값 (Error 가 아닐 수도 있다)
 * @returns 코드 문자열. 코드를 못 찾으면 null
 */
function kakaoErrorCode(error: unknown): string | null {
  if (!error || typeof error !== 'object') return null;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' && code.length > 0 ? code : null;
}

/**
 * 사용자가 카카오 인증 화면(카카오톡 앱 / 카카오계정 웹)을 스스로 닫았는지.
 *
 * 취소는 정상 흐름이므로 에러로 기록하면 안 된다. 2026-08-25 조사에서 Sentry
 * 의 카카오 에러가 **전부** 이 취소였고(4건/4명), 그 노이즈 때문에 "카카오
 * 로그인이 실패하고 있다"고 오판할 뻔했다. 진짜 실패만 남아야 관측이 뜻을 갖는다.
 *
 * @param error kakaoNativeLogin() 이 reject 한 값
 * @returns 사용자 취소면 true
 */
function isKakaoUserCancel(error: unknown): boolean {
  return kakaoErrorCode(error) === 'Cancelled';
}

/**
 * kakao-auth 가 돌려주는 로그인 자격.
 *  - otp      : 새 형식(v=2) — 1회용 로그인 토큰. verifyOtp 로 세션을 만든다(비밀번호·다른 기기 세션 무변경).
 *  - password : 옛 형식 — 서버가 v=2 를 모르는 경우(배포 전)의 호환 경로.
 */
type KakaoCredential =
  | { kind: 'otp'; tokenHash: string }
  | { kind: 'password'; email: string; password: string };

/**
 * kakao-auth 응답 값(JSON 본문 또는 복귀 주소 쿼리)에서 자격을 꺼낸다.
 *
 * @param tokenHash - 새 형식 토큰 (없으면 null)
 * @param email     - 옛 형식 이메일 (없으면 null)
 * @param password  - 옛 형식 비밀번호 (없으면 null)
 * @returns 자격, 둘 다 없으면 null
 */
function toKakaoCredential(
  tokenHash: string | null | undefined,
  email: string | null | undefined,
  password: string | null | undefined,
): KakaoCredential | null {
  if (tokenHash) return { kind: 'otp', tokenHash };
  if (email && password) return { kind: 'password', email, password };
  return null;
}

/**
 * 카카오 자격으로 주어진 클라이언트에 세션을 만든다.
 *
 * @param client     - 전역 supabase 또는 통합 로그인용 임시 클라이언트
 * @param credential - acquireKakaoCredentials 결과
 * @returns supabase-js 의 { data: { session, user }, error }
 * 주의: 1회용 토큰은 한 번만 쓸 수 있다 — 실패 후 같은 값으로 재시도하지 말 것(카카오 로그인부터 다시).
 */
function signInWithKakaoCredential(client: SupabaseClient, credential: KakaoCredential) {
  return credential.kind === 'otp'
    ? client.auth.verifyOtp({ token_hash: credential.tokenHash, type: 'email' })
    : client.auth.signInWithPassword({ email: credential.email, password: credential.password });
}

/** 웹 카카오 로그인 확인값을 두는 sessionStorage 키(탭 단위 — 로그인을 시작한 탭에만 남는다). */
const KAKAO_WEB_NONCE_KEY = 'synclink.kakaoWebNonce';

/**
 * 웹 카카오 로그인 시작 — 1회용 확인값을 만들어 이 탭의 sessionStorage 에 둔다.
 *
 * @returns 복귀 주소에 실어 보낼 확인값(16바이트 난수의 16진수)
 */
function startKakaoWebNonce(): string {
  const nonce = Array.from(getRandomBytes(16), (b) => b.toString(16).padStart(2, '0')).join('');
  try {
    (globalThis as typeof globalThis & { sessionStorage?: Storage }).sessionStorage?.setItem(KAKAO_WEB_NONCE_KEY, nonce);
  } catch {
    // 저장소가 막힌 브라우저 — 콜백에서 대조가 실패해 로그인이 안 된다(안전한 쪽으로 실패).
  }
  return nonce;
}

/**
 * 웹 /auth/callback 에서 카카오 1회용 토큰으로 로그인을 마친다.
 *
 * 이 탭이 시작한 로그인(sessionStorage 의 확인값 = 복귀 주소의 n)일 때만 토큰을 쓴다.
 * 확인값은 성공·실패와 관계없이 한 번 읽으면 지운다.
 *
 * @param tokenHash - 복귀 주소의 token_hash
 * @param nonce     - 복귀 주소의 n
 * @throws 확인값 불일치(이 탭이 시작하지 않은 로그인) · 토큰 만료/재사용
 */
export async function completeKakaoWebSignIn(tokenHash: string, nonce: string | null): Promise<void> {
  let expected: string | null = null;
  try {
    const store = (globalThis as typeof globalThis & { sessionStorage?: Storage }).sessionStorage;
    expected = store?.getItem(KAKAO_WEB_NONCE_KEY) ?? null;
    store?.removeItem(KAKAO_WEB_NONCE_KEY);
  } catch {
    expected = null;
  }
  if (!expected || !nonce || expected !== nonce) {
    const err = new Error('카카오 로그인을 다시 시작해 주세요.');
    void logError({ context: 'auth.kakao.web-nonce-mismatch', error: err, details: { hasExpected: !!expected, hasNonce: !!nonce } });
    throw err;
  }
  const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'email' });
  if (error) {
    void logError({ context: 'auth.kakao.signin-otp', error });
    throw error;
  }
}

/**
 * Kakao 자격 획득.
 *  - 네이티브: 카카오 SDK access token → kakao-auth POST(v=2) → 1회용 토큰(서버가 옛 버전이면 email/password).
 *  - 웹(통합 로그인 B 계정): WebBrowser 로 Kakao 동의 → Edge 가 appReturn?v=2&token_hash=.. 로 되돌려보낸 값을 추출.
 */
async function acquireKakaoCredentials(): Promise<KakaoCredential> {
  // ── 네이티브: Kakao SDK (2026-08-15~) ──────────────────────────────────────
  // 카카오톡이 깔려 있으면 앱으로 넘어가 인증하고, 없으면 SDK 가 카카오계정 로그인으로
  // 알아서 폴백한다. 종전 웹뷰 방식은 성공률 0% 였다(계정 비밀번호를 요구해서).
  if (Platform.OS !== 'web') {
    // 🔴 SDK 가 초기화되지 않은 상태로 kakaoNativeLogin() 을 부르면 네이티브
    //    메인스레드 Handler 안에서 예외가 터져 **앱이 강제종료**된다. 아래의
    //    try/catch 는 JS 예외만 잡으므로 그 크래시는 막지 못한다 — 그래서
    //    호출 자체를 차단한다. (Sentry SYNKLINK-19)
    if (!kakaoSdkInitialized) {
      const err = new Error('카카오 로그인을 사용할 수 없습니다. 앱을 최신 버전으로 업데이트해 주세요.');
      await logError({ context: 'auth.kakao.sdk-not-ready', error: err });
      throw err;
    }

    let accessToken: string;
    try {
      const token = await kakaoNativeLogin();
      accessToken = token.accessToken;
    } catch (error) {
      // 사용자가 스스로 닫은 것은 정상 흐름이라 기록하지 않는다. 기록하면 진짜
      // 실패가 그 노이즈에 묻힌다 — 실제로 묻혀 있었다(2026-08-25 조사).
      if (isKakaoUserCancel(error)) throw new Error('cancelled');
      // 실패 사유 코드를 context 에 붙여 Sentry 에서 원인별로 갈라 보이게 한다.
      // production 빌드는 details 를 Sentry 로 보내지 않으므로(errorLogger 의
      // 사용자 활동 비공개 정책) code 를 남길 자리는 context 밖에 없다.
      const code = kakaoErrorCode(error);
      await logError({
        context: code ? `auth.kakao.native-login.${code}` : 'auth.kakao.native-login',
        error,
        details: { code },
      });
      // «취소»로 돌려주면 화면이 아무 말도 하지 않아 버튼이 고장 난 것처럼 보인다
      throw new Error(t('auth.login.error'));
    }

    // 🔴 access token 을 서버로 보내 **서버가 카카오에 검증**한다.
    //    email 을 클라이언트가 만들어 보내면 남의 계정을 가져갈 수 있다.
    const res = await fetch(`${SUPABASE_URL}/functions/v1/kakao-auth`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: SUPABASE_ANON_KEY },
      // v: 2 → 1회용 로그인 토큰으로 응답(서버 머리 주석 참고)
      body: JSON.stringify({ accessToken, v: 2 }),
    });
    const payload = (await res.json().catch(() => null)) as
      | { tokenHash?: string; email?: string; password?: string; error?: string }
      | null;

    const credential = res.ok ? toKakaoCredential(payload?.tokenHash, payload?.email, payload?.password) : null;
    if (!credential) {
      const err = new Error(payload?.error ?? 'Kakao 로그인 응답이 올바르지 않습니다.');
      await logError({
        context: 'auth.kakao.native-exchange',
        error:   err,
        details: { status: res.status, hasTokenHash: !!payload?.tokenHash, hasEmail: !!payload?.email },
      });
      throw err;
    }
    return credential;
  }

  // ── 웹: 기존 WebBrowser 경로 유지 ──────────────────────────────────────────
  // (웹에서는 signInWithKakao 가 window.location.assign 으로 먼저 빠지므로 여기까지
  //  오지 않지만, 통합 로그인의 B 계정 로그인 등 다른 호출부를 위해 남겨 둔다.)
  const appReturn = Linking.createURL('/auth/callback');
  // 복귀 주소(state)에만 v=2 를 싣는다. openAuthSessionAsync 의 대기 주소는 쿼리 없는 appReturn 그대로.
  const authUrl = buildKakaoAuthUrl(`${appReturn}${appReturn.includes('?') ? '&' : '?'}v=2`);

  const result = await WebBrowser.openAuthSessionAsync(authUrl, appReturn, { showInRecents: false });
  if (result.type !== 'success') {
    // Diagnostic (2026-07): this early return never logged, so native Kakao
    // failures were invisible in error_logs. A non-'success' type can mean the
    // synclink://auth/callback redirect wasn't captured (custom-tab / scheme
    // handling) — that is a real failure worth logging.
    //
    // But 'cancel'/'dismiss' are the user simply closing the sheet, and logging
    // those buried the real failures in noise (2026-08-25). Log only the rest.
    if (result.type !== 'cancel' && result.type !== 'dismiss') {
      await logError({
        context: `auth.kakao.websession-not-success.${result.type}`,
        error:   new Error(`openAuthSessionAsync returned type=${result.type}`),
        details: { type: result.type },
      });
    }
    throw new Error('cancelled');
  }
  const errParam = extractQueryParam(result.url, 'error');
  if (errParam) {
    const err = new Error(`Kakao 로그인 오류: ${decodeURIComponent(errParam)}`);
    await logError({ context: 'auth.kakao.edge-error', error: err, details: { errParam } });
    throw err;
  }
  const credential = toKakaoCredential(
    extractQueryParam(result.url, 'token_hash'),
    extractQueryParam(result.url, 'email'),
    extractQueryParam(result.url, 'password'),
  );
  if (!credential) {
    const err = new Error('Kakao 로그인 응답이 올바르지 않습니다.');
    await logError({
      context: 'auth.kakao.malformed-response',
      error:   err,
      details: { hasTokenHash: !!extractQueryParam(result.url, 'token_hash'), hasEmail: !!extractQueryParam(result.url, 'email') },
    });
    throw err;
  }
  return credential;
}

/**
 * Unlink a previously linked OAuth identity. Cannot unlink the last identity
 * (Supabase enforces — would orphan the account).
 */
export async function unlinkProvider(provider: 'google' | 'kakao' | 'apple'): Promise<void> {
  const { data, error } = await supabase.auth.getUserIdentities();
  if (error) throw error;
  const target = data?.identities?.find((i) => i.provider === provider);
  if (!target) throw new Error(`unlinkProvider: ${provider} 가 연결되지 않았습니다`);
  const { error: unlinkError } = await supabase.auth.unlinkIdentity(target);
  if (unlinkError) throw unlinkError;
}

/**
 * Sign out the current user.
 * Clears both the Google cached credential and the Supabase session.
 */
export async function signOut(): Promise<void> {
  // Clear Google cached credential (prevents auto-reselect next time)
  try {
    await GoogleSignin.signOut();
  } catch {
    // GoogleSignin may fail if never signed in with Google — safe to ignore
  }

  // 이 기기로는 더 알리지 않는다 — 로그인 정보가 있는 동안에만 지울 수 있다
  await Promise.all([releasePushToken(), forgetLiveDrawingDevice(), leaveLocation()]);
  // local = 이 기기만. 기본값은 «모든 기기»라 웹에서 로그아웃하면 휴대폰 위젯·위치 공유까지 끊겼다
  const { error } = await supabase.auth.signOut({ scope: 'local' });
  if (error) throw error;
}

/**
 * Get the current active session, if any.
 * Returns null if the user is not logged in or the session has expired.
 */
export async function getSession(): Promise<AuthSession | null> {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (!session) return null;
  return toAuthSession(session);
}

/**
 * Force-refresh the access token using the stored refresh token.
 * The Supabase client handles auto-refresh; call this for manual refresh.
 */
export async function refreshSession(): Promise<AuthSession> {
  const { data: { session }, error } = await supabase.auth.refreshSession();
  if (error) throw error;
  if (!session) throw new Error('세션 갱신에 실패했습니다. 다시 로그인해 주세요.');
  return toAuthSession(session);
}

/**
 * Subscribe to auth state changes (login / logout / token refresh events).
 * Fires immediately with the current session state on subscription.
 *
 * @param callback - Called with the new session (null = signed out)
 * @returns Unsubscribe function — call on component unmount
 */
export function onAuthStateChange(
  callback: (session: AuthSession | null) => void,
): () => void {
  const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
    if (event === 'INITIAL_SESSION' && !session) {
      // 망이 끊긴 채 켜면 약 30초 뒤 «세션 없음»이 온다 — 로그인은 기기에 그대로 있다. 로그아웃으로 다루지 않고
      // 기다린다: 망이 돌아오면 TOKEN_REFRESHED 가 온다(서버가 거절한 세션이면 supabase-js 가 먼저 지운다)
      void hasStoredSession().then((kept) => { if (!kept) callback(null); });
      return;
    }
    callback(session ? toAuthSession(session) : null);
  });

  // Return the unsubscribe function for cleanup
  return () => subscription.unsubscribe();
}

/**
 * public.users 에서 한 사용자의 프로필(UserRow)을 받아 온다.
 * onAuthStateChange 직후 인증 스토어를 채울 때 쓴다(부팅 로딩 화면이 이 결과를 기다린다).
 *
 * 2026-11-27 변경(LEAD 결정 «연결 안내 + 다시 시도»):
 *   - 반환값을 `UserRow | null` → ProfileLookup(found / missing / unreachable) 으로 바꿨다.
 *     예전엔 연결 실패도 null(=프로필 없음)이라, 서버 장애(11-25) 때 로그인한 사용자가
 *     게스트처럼 보였다. 이제 호출부가 «서버에 닿지 않음» 을 따로 처리한다.
 *   - 시간 제한을 건다. Android 는 요청 시간 제한이 없어(OkHttp 0 = 무제한) 서버가 대답하지
 *     않으면 로딩 화면이 끝나지 않았다. 제한을 넘기면 요청을 중단(abort)하고 'unreachable'.
 *     postgrest-js 는 중단된 요청을 재시도하지 않고 `status: 0` 으로 돌려준다(2.103.3 기준).
 *
 * @param userId    - 조회할 사용자 ID(auth.users.id 와 같다)
 * @param timeoutMs - 요청 시간 제한(ms). 기본 PROFILE_FETCH_TIMEOUT_MS. 테스트에서 짧게 준다.
 * @returns found(행) / missing(서버는 대답했지만 행 없음·4xx) / unreachable(연결 실패·시간 초과·5xx)
 *
 * ⚠️ 던지지 않는다 — 판정은 classifyProfileResponse(src/lib/bootConnection.ts) 한 곳에서만 한다.
 */
export async function getUserProfile(
  userId: string,
  timeoutMs: number = PROFILE_FETCH_TIMEOUT_MS,
): Promise<ProfileLookup<UserRow>> {
  // 1) 시간 제한 — 넘기면 진행 중인 요청(재시도 대기 포함)을 중단한다
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    // 2) 조회 — .single() 은 0행이면 406(PGRST116) 오류로 돌아온다
    const res = await supabase
      .from('users')
      .select('*')
      .eq('id', userId)
      .abortSignal(controller.signal)
      .single();
    // 3) 판정 — 상태 0·5xx 만 'unreachable', 나머지 오류는 기존처럼 'missing'
    return classifyProfileResponse<UserRow>(res);
  } finally {
    // 응답이 먼저 오면 타이머를 지워, 끝난 요청에 abort 가 늦게 걸리지 않게 한다
    clearTimeout(timer);
  }
}

/**
 * Update the authenticated user's public profile fields.
 *
 * @param updates - Partial update: nickname, avatar_url, and/or notification_settings
 * @returns Updated UserRow
 */
export async function updateProfile(
  updates: Partial<Pick<UserRow, 'nickname' | 'avatar_url' | 'notification_settings' | 'country_code'>>,
): Promise<UserRow> {
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) throw new Error('로그인이 필요합니다.');

  // Supabase Database generic requires a Relationships field in each table definition.
  // Omitting it causes the Update type to resolve as never. Safe to cast here.
  const { data, error } = await (supabase.from('users') as any)
    .update(updates)
    .eq('id', user.id)
    .select()
    .single();

  if (error || !data) throw error ?? new Error('프로필 업데이트에 실패했습니다.');
  return data;
}

/**
 * Upload a new avatar image to Supabase Storage and update the user profile.
 *
 * Flow:
 *  1. Fetch the local image as a blob via the file URI
 *  2. Upload to the 'avatars' bucket at path {userId}/avatar.{ext}
 *     (upsert=true overwrites existing avatar)
 *  3. Return the public URL for the uploaded file
 *
 * The caller is responsible for calling updateProfile({ avatar_url }) after this.
 *
 * Prerequisites: 'avatars' bucket must exist in Supabase Storage with public read access.
 *
 * @param localUri - expo-image-picker result URI (file:// or content:// scheme)
 * @returns Public URL of the uploaded avatar
 * @throws Error if not authenticated or upload fails
 */
/**
 * Read a local image URI into a binary payload Supabase Storage will
 * accept on every platform.
 *
 * - Native (iOS/Android): expo-file-system reads as base64, then we
 *   convert to a Uint8Array. Avoids the empty-blob bug RN's `fetch` has
 *   against `file://` URIs.
 * - Web: file:// access is denied, but the picker returns an http(s) or
 *   blob: URI which `fetch` handles correctly. Returns the Blob directly.
 */
export async function readImageBinary(
  localUri: string,
  /**
   * Optional base64 string already decoded by the caller (e.g.
   * `ImagePicker.launchImageLibraryAsync({ base64: true })`). When
   * present we bypass expo-file-system entirely — that path returns an
   * empty string for some iOS photo asset URIs (ph://) which silently
   * uploaded 0-byte files. See DEBUG_2026-04-26_avatar-upload.md.
   */
  preDecodedBase64?: string | null,
): Promise<{
  uri: string; ext: string; mimeType: string; body: Uint8Array | Blob;
}> {
  const lastDot = localUri.lastIndexOf('.');
  const rawExt  = lastDot > -1 ? localUri.slice(lastDot + 1).toLowerCase() : '';
  const ext     = rawExt.replace(/[^a-z0-9]/g, '').slice(0, 4) || 'jpg';
  const mimeType = ext === 'png'  ? 'image/png'
                  : ext === 'gif' ? 'image/gif'
                  : ext === 'webp' ? 'image/webp'
                  : 'image/jpeg';

  // Caller-supplied base64 is the most reliable path on native — short
  // circuit before we touch the file system.
  if (preDecodedBase64 && preDecodedBase64.length > 0) {
    return { uri: localUri, ext, mimeType, body: base64ToUint8Array(preDecodedBase64) };
  }

  if (Platform.OS === 'web') {
    const res  = await fetch(localUri);
    const blob = await res.blob();
    return { uri: localUri, ext, mimeType, body: blob };
  }

  // Native fallback — only reached when the caller doesn't supply
  // base64 (e.g. uploadSpaceCover from EditSpaceModal which still uses
  // file:// URIs). Known to produce empty strings for ph:// — callers
  // hitting that case should switch to base64-true ImagePicker too.
  const base64 = await FileSystem.readAsStringAsync(localUri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const body = base64ToUint8Array(base64);
  return { uri: localUri, ext, mimeType, body };
}

/** Decode a base64 string to bytes without depending on `atob` polyfills. */
function base64ToUint8Array(base64: string): Uint8Array {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const lookup = new Uint8Array(256);
  for (let i = 0; i < chars.length; i++) lookup[chars.charCodeAt(i)] = i;
  let len = base64.length;
  while (len > 0 && base64.charCodeAt(len - 1) === 61) len--;
  const byteLen = (len * 3) >> 2;
  const out = new Uint8Array(byteLen);
  let p = 0;
  for (let i = 0; i < len; i += 4) {
    const c0 = lookup[base64.charCodeAt(i)]     ?? 0;
    const c1 = lookup[base64.charCodeAt(i + 1)] ?? 0;
    const c2 = lookup[base64.charCodeAt(i + 2)] ?? 0;
    const c3 = lookup[base64.charCodeAt(i + 3)] ?? 0;
    if (p < byteLen) out[p++] = (c0 << 2) | (c1 >> 4);
    if (p < byteLen) out[p++] = ((c1 & 15) << 4) | (c2 >> 2);
    if (p < byteLen) out[p++] = ((c2 & 3) << 6) | c3;
  }
  return out;
}

export async function uploadAvatar(
  localUri: string,
  /**
   * Pre-decoded base64 from `ImagePicker.launchImageLibraryAsync({ base64: true })`.
   * Strongly preferred — bypasses iOS photo-asset URI quirks that cause
   * silent 0-byte uploads (DEBUG_2026-04-26_avatar-upload.md).
   */
  base64?: string | null,
): Promise<string> {
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) throw new Error('로그인이 필요합니다.');

  // Read the picked file as a binary ArrayBuffer.
  const { uri, ext, mimeType, body } = await readImageBinary(localUri, base64);
  // Diagnostic: confirm we actually read bytes (RN's empty-blob bug
  // would silently send 0). Surfaces in Metro/browser console.
  const bodySize = body instanceof Uint8Array ? body.byteLength : (body as Blob).size;
  // eslint-disable-next-line no-console
  console.info('[uploadAvatar] read', { uri, ext, mimeType, bytes: bodySize });
  if (bodySize === 0) {
    throw new Error('이미지 파일을 읽지 못했습니다 (0 bytes). 다시 시도해 주세요.');
  }

  const filePath = `${user.id}/avatar.${ext}`;

  const { data: uploadData, error: uploadError } = await supabase.storage
    .from('avatars')
    .upload(filePath, body, {
      contentType: mimeType,
      upsert: true,
    });
  // eslint-disable-next-line no-console
  console.info('[uploadAvatar] storage result', { path: filePath, ok: !uploadError, error: uploadError?.message, data: uploadData });

  if (uploadError) {
    // Translate common Supabase Storage errors into Korean user-facing messages
    // so the UI shows a readable reason instead of an SDK string.
    // Bucket-not-found is the most common failure mode when the 'avatars' bucket
    // has not yet been created in the Supabase dashboard.
    const raw = uploadError.message ?? '';
    if (/bucket.*not.*found/i.test(raw) || /resource.*not.*found/i.test(raw)) {
      throw new Error(
        '프로필 사진 저장소(avatars 버킷)가 설정되지 않았습니다. 관리자에게 문의해 주세요.',
      );
    }
    if (/permission/i.test(raw) || /unauthorized/i.test(raw) || /row.?level.?security/i.test(raw)) {
      throw new Error('프로필 사진 업로드 권한이 없습니다. 다시 로그인해 주세요.');
    }
    // Fall through: preserve original error for engineers while giving
    // the user a generic message.
    throw new Error(`프로필 사진 업로드에 실패했습니다: ${raw}`);
  }

  // Get the public URL (bucket must be public in Supabase Storage settings).
  // Append a cache-buster so React Native's Image component refetches on
  // every upload — Supabase reuses the same path per user, so the URL is
  // otherwise byte-identical across uploads and RN's image cache would
  // keep showing the old picture.
  const { data: { publicUrl } } = supabase.storage
    .from('avatars')
    .getPublicUrl(filePath);

  return `${publicUrl}?t=${Date.now()}`;
}

/**
 * Update the user's per-type notification preferences.
 * Stored in users.notification_preferences JSONB column (migration 006).
 *
 * @param prefs - Partial notification preferences to update (merged with existing)
 * @returns Updated UserRow
 */
export async function updateNotificationPreferences(
  prefs: Partial<NotificationPreferences>,
): Promise<UserRow> {
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError || !user) throw new Error('로그인이 필요합니다.');

  // Merge with existing preferences before saving (partial update)
  const { data: existing } = await (supabase.from('users') as any)
    .select('notification_preferences')
    .eq('id', user.id)
    .single();

  const merged: NotificationPreferences = {
    ...(DEFAULT_NOTIFICATION_PREFERENCES),
    ...(existing?.notification_preferences ?? {}),
    ...prefs,
  };

  const { data, error } = await (supabase.from('users') as any)
    .update({ notification_preferences: merged })
    .eq('id', user.id)
    .select()
    .single();

  if (error || !data) throw error ?? new Error('알림 설정 저장에 실패했습니다.');
  return data;
}

/**
 * Permanently delete the authenticated user's account.
 *
 * Flow:
 *  1. Get the current session to extract the access token
 *  2. Call the `delete-account` Edge Function with the Bearer token
 *     — the function uses the service role key to call auth.admin.deleteUser()
 *  3. Sign out locally to clear cached credentials
 *
 * The Edge Function handles ON DELETE CASCADE for all dependent rows.
 * The client anon key cannot call auth.admin.deleteUser() directly.
 *
 * @throws Error if not authenticated or if the Edge Function returns an error
 */
export async function deleteAccount(): Promise<void> {
  // Retrieve the active session — needed to pass the access token to the Edge Function
  const { data: { session }, error: sessionError } = await supabase.auth.getSession();
  if (sessionError || !session) {
    // 세션 누락 — 만료 또는 네트워크 이슈. 서버 쪽에서도 같은 컨텍스트로 추적 가능
    await logError({
      context: 'auth.delete-account.no-session',
      error:   sessionError ?? new Error('no session'),
    });
    throw new Error('로그인이 필요합니다.');
  }

  // Invoke the delete-account Edge Function with the user's Bearer token.
  // The function validates the JWT and then uses the service role key to
  // call auth.admin.deleteUser() on the verified user ID.
  const { error } = await supabase.functions.invoke('delete-account', {
    headers: {
      // Pass the session token so the Edge Function can verify the caller's identity
      Authorization: `Bearer ${session.access_token}`,
    },
  });

  if (error) {
    // Edge Function 호출 실패 — 서버 쪽에서도 별도로 로깅되지만 클라이언트 관점 메타데이터 (네트워크 등)도 남김
    await logError({
      context: 'auth.delete-account.invoke',
      error,
      userId:  session.user.id,
    });
    // error.message may contain a server-side message; fall back to generic Korean message
    throw new Error(error.message ?? '계정 삭제에 실패했습니다. 잠시 후 다시 시도해 주세요.');
  }

  // 서버 것은 계정과 함께 지워졌다 — 이 휴대폰이 위치를 계속 재지 않게 멈춘다
  await leaveLocation();

  // 로그아웃 요청이 망 때문에 실패해도 지운 계정의 이름·상대가 다음에 켤 때 보이지 않게
  await clearBootSnapshot();

  // Clear local session after successful server-side deletion.
  // We downgrade the previous "silent catch" to a console.warn so Metro still
  // records sign-out errors (e.g. network offline after delete) for triage.
  try {
    await supabase.auth.signOut();
  } catch (signOutErr) {
    console.warn('[authService.deleteAccount] signOut failed (non-fatal):', signOutErr);
  }
}

/**
 * Sign in with email and password (development only).
 * Uses Supabase email/password auth — account must be pre-created in the dashboard.
 * Only call this from __DEV__ code paths; never ship in production.
 *
 * @param email    - Test account email
 * @param password - Test account password
 */
export async function signInWithEmail(email: string, password: string): Promise<SignInResult> {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  if (!data.session) throw new Error('세션을 생성하지 못했습니다.');
  return buildSignInResult(data.session);
}

// ─── Private helpers ──────────────────────────────────────────────────────────

/**
 * Converts a Supabase Session object to our internal AuthSession shape.
 */
function toAuthSession(session: Session): AuthSession {
  return {
    userId: session.user.id,
    email: session.user.email ?? null,
    accessToken: session.access_token,
    refreshToken: session.refresh_token,
    expiresAt: new Date((session.expires_at ?? 0) * 1000),
  };
}

/**
 * Builds a full SignInResult from an active Supabase session.
 * Fetches the user's public profile row and detects first-time sign-in.
 *
 * @param session - Active Supabase session (returned after signInWithIdToken or code exchange)
 */
async function buildSignInResult(session: Session): Promise<SignInResult> {
  const authSession = toAuthSession(session);

  // The handle_new_user trigger creates a public.users row automatically.
  // This fetch should always succeed; error here indicates a migration issue.
  // Cast through `unknown` because the generated Database types omit a
  // Relationships entry for `users`, which makes the row resolve as `never`.
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('id', session.user.id)
    .single();
  const userRow = data as unknown as UserRow | null;

  if (error || !userRow) {
    throw new Error('사용자 프로필을 불러오지 못했습니다. 잠시 후 다시 시도해 주세요.');
  }

  // Treat a user as "new" when their nickname hasn't been set yet.
  // The handle_new_user trigger defaults nickname to the email username part
  // (split_part(email, '@', 1)), so we detect that state here and route them
  // to the nickname onboarding screen instead of straight to tabs.
  const emailUsername = (session.user.email ?? '').split('@')[0];
  const isNewUser = !userRow.nickname || userRow.nickname === emailUsername;

  return {
    session: authSession,
    user: userRow,
    isNewUser,
  };
}

/**
 * Type guard: checks if an error has a Google Sign In status code.
 */
function isStatusCodeError(err: unknown, code: string | number): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    'code' in err &&
    (err as { code: unknown }).code === code
  );
}
