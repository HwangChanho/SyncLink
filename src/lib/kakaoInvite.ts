/**
 * kakaoInvite — 커플 초대를 카카오톡 카드(그림·제목·«수락하기»)로 보낸다(LEAD 12-23 «url 안 나오고 북마크 형식으로만»).
 *
 * 카드 단추는 초대 웹 주소를 연다. 받는 쪽 웹 화면이 앱 받기·앱 열기를 이어 준다(couple/accept/[code]).
 * 🔴 웹 주소의 도메인은 카카오 개발자 콘솔 «제품 링크 관리 › 웹 도메인»에 등록돼 있어야 단추가 보인다.
 */
import { Platform } from 'react-native';
import { shareFeedTemplate } from '@react-native-kakao/share';
import { isKakaoSdkReady } from '@/services/authService';

/** 카드 그림 — public/get/og.png(1200×630) */
const CARD_IMAGE = { url: 'https://synclink.pages.dev/get/og.png', width: 1200, height: 630 };

/** 카드에 들어가는 것 */
export interface KakaoInviteCard {
  title: string;
  /** 단추 글 */
  button: string;
  /** 단추·그림을 누르면 열리는 초대 링크 */
  url: string;
}

/**
 * 카카오톡 친구 고르기 화면을 연다.
 * @returns 열었으면 true. 웹이거나 카카오톡이 없거나 실패하면 false(부른 쪽이 공유 창을 연다)
 */
export async function sendKakaoInvite({ title, button, url }: KakaoInviteCard): Promise<boolean> {
  // SDK 가 준비되지 않은 채 부르면 JS 가 못 잡는 네이티브 오류로 앱이 꺼진다(SYNKLINK-19)
  if (Platform.OS === 'web' || !isKakaoSdkReady()) return false;
  const link = { webUrl: url, mobileWebUrl: url };
  try {
    await shareFeedTemplate({
      template: {
        content: { title, imageUrl: CARD_IMAGE.url, imageWidth: CARD_IMAGE.width, imageHeight: CARD_IMAGE.height, link },
        buttons: [{ title: button, link }],
      },
      useWebBrowserIfKakaoTalkNotAvailable: false,
    });
    return true;
  } catch {
    // 카카오톡이 없는 것은 오류가 아니다 — 공유 창으로 넘어간다
    return false;
  }
}
