/**
 * coupleInvite — 커플 초대 코드·링크를 다루는 순수 함수와 «로그인 전에 받은 초대» 보관(2.0).
 *
 * 링크 형식은 기존 초대와 같다: `https://synclink.pages.dev/space/<코드>`(Universal Link / App Link).
 *   앱이 있으면 앱이 열리고(_layout 의 딥링크 처리), 없으면 웹 페이지가 열린다.
 * 로그인 전에 링크를 누른 사람은 코드를 기기에 보관해 두었다가, 로그인 뒤 수락 화면으로 이어 준다.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';

/** 초대 코드 형식 — spaces.invite_code_format 검사(^[A-Z0-9]{6}$)와 같다 */
const INVITE_CODE = /^[A-Z0-9]{6}$/;

/** 로그인 전에 받은 초대 코드를 보관하는 키 */
const PENDING_KEY = '@uriharu/pending_couple_invite';

/** 설치하며 가져온 초대(Android = Play 설치 정보 · iPhone = 복사된 초대 링크)를 이미 찾아봤는지. 한 번만 찾는다 — 지난 초대로 되돌아가지 않게 */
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
 * 초대가 이미 왔으니 설치하며 가져온 초대는 더 찾지 않는다 — 안 그러면 닫거나 끝낸 초대가 복사된 링크에서 되살아난다.
 * @param code - 초대 코드(형식이 아니면 보관하지 않는다)
 */
export async function savePendingInvite(code: string): Promise<void> {
  const normalized = normalizeInviteCode(code);
  if (!normalized) return;
  await AsyncStorage.multiSet([[PENDING_KEY, normalized], [INSTALL_READ_KEY, '1']]);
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
 *   iPhone  = App Store. 스토어는 코드를 넘겨주지 않아, 누를 때 초대 링크를 복사해 두고(copyInviteForInstall) 앱이 첫 실행에 읽는다.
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
 * iPhone 웹에서 앱을 받으러 가기 직전에 초대를 복사해 둔다. 글 = 코드, 링크 = 초대 주소를 함께 담는다.
 *   링크 → 새 앱이 첫 실행에 알아서 읽는다(허용 창을 띄우지 않고 «링크가 있나»를 먼저 볼 수 있는 것은 링크뿐이다)
 *   글   → 2.2.0 까지의 앱은 코드 칸에 붙여넣는다(칸이 8자라 주소를 붙이면 잘린다)
 * 🔴 iPhone 사파리는 선택된 글이 없으면 복사를 거부한다 → 잠깐 글을 만들어 선택한다. 곧바로 스토어로 넘어가므로 기다림이 없는 옛 방식(execCommand)을 쓴다.
 * 복사가 막혀도 그냥 넘어간다 — 돌아와서 누르는 «앱 열고 수락»이 남아 있다.
 */
export function copyInviteForInstall(code: string): void {
  const text = document.createElement('span');
  text.textContent = code;
  text.style.cssText = 'position:fixed;top:0;opacity:0;user-select:text;-webkit-user-select:text';
  document.body.appendChild(text);
  const selection = window.getSelection();
  selection?.selectAllChildren(text);
  const onCopy = (event: ClipboardEvent) => {
    event.preventDefault();
    event.clipboardData?.setData('text/plain', code);
    event.clipboardData?.setData('text/uri-list', buildCoupleInviteUrl(code));
  };
  document.addEventListener('copy', onCopy);
  document.execCommand('copy');
  document.removeEventListener('copy', onCopy);
  selection?.removeAllRanges();
  text.remove();
}

/**
 * 초대 링크에서 코드를 꺼낸다.
 * @param url - 주소. 우리 초대 주소(/space/<코드> · 옛 /space/join/<코드>)가 아니면 null
 */
export function inviteCodeFromUrl(url: string | null | undefined): string | null {
  const [, code] = /^https:\/\/synclink\.pages\.dev\/space\/(?:join\/)?([^/?#]+)/.exec(url ?? '') ?? [];
  return normalizeInviteCode(code);
}

/** 복사된 링크를 보는 iPhone 네이티브 부품(2.2.1~ · modules/install-source). 없는 앱에서는 null */
interface ClipboardLinkModule {
  /** 복사된 것 중에 링크가 있나 — 허용 창이 뜨지 않는다 */
  hasClipboardLink?: () => boolean;
  /** 복사된 링크를 읽는다 — iOS 가 «붙여넣기 허용»을 묻고, 거절하면 null */
  readClipboardLink?: () => Promise<string | null>;
}

/**
 * 복사된 초대 링크가 있으면 코드를 꺼낸다(iPhone 만). 링크가 없으면 허용 창 없이 끝난다.
 * @returns 초대 코드. 링크가 없거나, 거절했거나, 다른 링크면 null
 */
export async function readClipboardInvite(): Promise<string | null> {
  if (Platform.OS !== 'ios') return null;
  const native = requireOptionalNativeModule<ClipboardLinkModule>('InstallSource');
  if (!native?.hasClipboardLink?.()) return null;
  return inviteCodeFromUrl(await native.readClipboardLink?.());
}

/**
 * 초대를 통해 설치했으면 그 코드를 꺼낸다(설치 뒤 한 번만).
 * @param signedIn - 이미 로그인돼 있나. iPhone 에서 로그인된 채 켰으면 새로 깐 사람이 아니라 업데이트한 회원이므로 붙여넣기를 묻지 않는다
 * @returns 초대 코드 또는 null. 꺼낸 코드는 보관해 두어 수락이 끝날 때까지 이어진다
 */
export async function takeInstallInvite(signedIn: boolean): Promise<string | null> {
  if (Platform.OS === 'web' || await AsyncStorage.getItem(INSTALL_READ_KEY)) return null;
  if (Platform.OS === 'ios') {
    // 허용 창이 떠 있는 사이 또 불려도 두 번 묻지 않게 먼저 적는다
    await AsyncStorage.setItem(INSTALL_READ_KEY, '1');
    const copied = signedIn ? null : await readClipboardInvite();
    if (copied) await savePendingInvite(copied);
    return copied;
  }
  const referrer = await Application.getInstallReferrerAsync();
  await AsyncStorage.setItem(INSTALL_READ_KEY, '1');
  const code = normalizeInviteCode(/(?:^|&)invite=([^&]+)/.exec(referrer)?.[1]);
  if (code) await savePendingInvite(code);
  return code;
}
