/**
 * coupleInvite — 커플 초대 코드·링크를 다루는 순수 함수와 «로그인 전에 받은 초대» 보관(2.0).
 *
 * 링크 형식은 기존 초대와 같다: `https://synclink.pages.dev/space/<코드>`(Universal Link / App Link).
 *   앱이 있으면 앱이 열리고(_layout 의 딥링크 처리), 없으면 웹 페이지가 열린다.
 * 로그인 전에 링크를 누른 사람은 코드를 기기에 보관해 두었다가, 로그인 뒤 수락 화면으로 이어 준다.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

/** 초대 코드 형식 — spaces.invite_code_format 검사(^[A-Z0-9]{6}$)와 같다 */
const INVITE_CODE = /^[A-Z0-9]{6}$/;

/** 로그인 전에 받은 초대 코드를 보관하는 키 */
const PENDING_KEY = '@uriharu/pending_couple_invite';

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
