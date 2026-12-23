/**
 * coupleInvite — 커플 초대 코드·링크를 다루는 순수 함수와 «로그인 전에 받은 초대» 보관(2.0).
 *
 * 링크 형식은 기존 초대와 같다: `https://synclink.pages.dev/space/<코드>`(Universal Link / App Link).
 *   앱이 있으면 앱이 열리고(_layout 의 딥링크 처리), 없으면 웹 페이지가 열린다.
 * 로그인 전에 링크를 누른 사람은 코드를 기기에 보관해 두었다가, 로그인 뒤 수락 화면으로 이어 준다.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';
import { Platform } from 'react-native';

/** 초대 코드 형식 — spaces.invite_code_format 검사(^[A-Z0-9]{6}$)와 같다 */
const INVITE_CODE = /^[A-Z0-9]{6}$/;

/** 로그인 전에 받은 초대 코드를 보관하는 키 */
const PENDING_KEY = '@uriharu/pending_couple_invite';

/** Play 설치 정보를 이미 읽었는지(한 번만 읽는다 — 지난 초대로 되돌아가지 않게) */
const INSTALL_READ_KEY = '@uriharu/install_invite_read';

/** 스토어 주소 — public/get/index.html 과 같은 값 */
const APP_STORE_URL = 'https://apps.apple.com/kr/app/id6763083903';
const PLAY_PACKAGE = 'io.synclink.app';

/** 링크 기본 주소 — 기존 초대 공유(space/[id].tsx buildInviteUrl)와 같은 환경변수·기본값 */
const DEFAULT_LINK_BASE = 'https://synclink.pages.dev';

/**
 * 사용자가 입력했거나 링크에서 꺼낸 값을 초대 코드 형식으로 맞춘다.
 * @param raw - 입력값(대소문자·앞뒤 공백·가운데 하이픈 허용)
 * @returns 대문자 6자 코드, 형식이 아니면 null
 */
export function normalizeInviteCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const code = raw.trim().toUpperCase().replace(/[\s-]/g, '');
  return INVITE_CODE.test(code) ? code : null;
}

/**
 * 공유할 초대 링크.
 * @param code - 초대 코드
 * @param base - 기본 주소(시험용 주입). 기본 = EXPO_PUBLIC_INVITE_LINK_BASE 또는 synclink.pages.dev
 * @returns `<base>/space/<code>`
 */
export function buildCoupleInviteUrl(
  code: string,
  base: string = process.env.EXPO_PUBLIC_INVITE_LINK_BASE ?? DEFAULT_LINK_BASE,
): string {
  return `${base.replace(/\/$/, '')}/space/${code}`;
}

/**
 * 로그인 전에 받은 초대 코드를 보관한다(같은 키에 덮어쓴다 — 가장 최근 초대만 의미가 있다).
 * @param code - 초대 코드(형식이 아니면 보관하지 않는다)
 */
export async function savePendingInvite(code: string): Promise<void> {
  const normalized = normalizeInviteCode(code);
  if (!normalized) return;
  await AsyncStorage.setItem(PENDING_KEY, normalized);
}

/**
 * 보관해 둔 초대 코드를 읽는다(지우지 않는다 — 수락이 끝나야 지운다).
 * @returns 코드 또는 null
 */
export async function readPendingInvite(): Promise<string | null> {
  return normalizeInviteCode(await AsyncStorage.getItem(PENDING_KEY));
}

/** 보관해 둔 초대 코드를 지운다(수락 성공·사용자가 닫음·쓸 수 없는 초대일 때). */
export async function clearPendingInvite(): Promise<void> {
  await AsyncStorage.removeItem(PENDING_KEY);
}

/** 휴대폰 브라우저 종류. PC·태블릿 웹과 앱 안에서는 null */
export type PhoneBrowser = 'ios' | 'android' | null;

/**
 * 휴대폰 브라우저에서 열었나 — 초대 화면이 «앱 받기»를 보일지 가른다.
 * @param userAgent - 시험용 주입. 기본 = 지금 브라우저(앱에서는 빈 값)
 */
export function phoneBrowser(
  userAgent: string = Platform.OS === 'web' ? globalThis.navigator?.userAgent ?? '' : '',
): PhoneBrowser {
  if (/iPhone|iPod/.test(userAgent)) return 'ios';
  if (/Android/.test(userAgent)) return 'android';
  return null;
}

/**
 * 앱을 받으러 갈 주소.
 *   Android = 앱이 있으면 바로 앱, 없으면 Play. 초대 코드를 설치 정보에 실어 설치 뒤 takeInstallInvite 가 이어받는다.
 *   iPhone  = App Store. 설치 뒤로 코드를 넘길 길이 없어, 화면이 «링크를 다시 누르기»와 코드를 함께 보여 준다.
 */
export function buildAppInstallUrl(phone: Exclude<PhoneBrowser, null>, code: string): string {
  if (phone === 'ios') return APP_STORE_URL;
  const referrer = encodeURIComponent(`invite=${code}`);
  const play = `https://play.google.com/store/apps/details?id=${PLAY_PACKAGE}&referrer=${referrer}`;
  return `intent://couple/accept/${code}#Intent;scheme=synclink;package=${PLAY_PACKAGE};S.browser_fallback_url=${encodeURIComponent(play)};end`;
}

/** 이미 깔린 앱을 여는 주소 — 카카오톡 안 브라우저처럼 초대 링크가 앱으로 넘어가지 않는 곳에서 쓴다 */
export function buildAppOpenUrl(code: string): string {
  return `synclink://couple/accept/${code}`;
}

/**
 * Play 에서 초대를 통해 설치했으면 그 코드를 꺼낸다(Android 만 · 설치 뒤 한 번만).
 * @returns 초대 코드 또는 null. 꺼낸 코드는 보관해 두어 수락이 끝날 때까지 이어진다
 */
export async function takeInstallInvite(): Promise<string | null> {
  if (Platform.OS !== 'android' || await AsyncStorage.getItem(INSTALL_READ_KEY)) return null;
  const referrer = await Application.getInstallReferrerAsync();
  await AsyncStorage.setItem(INSTALL_READ_KEY, '1');
  const code = normalizeInviteCode(/(?:^|&)invite=([^&]+)/.exec(referrer)?.[1]);
  if (code) await savePendingInvite(code);
  return code;
}
