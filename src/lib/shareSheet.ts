/**
 * shareSheet — 폰 공유 창 열기(2.0 «부르기» — 시작 화면·질문 탭·홈에서 같이 쓴다).
 *
 * 앱 = OS 공유 창(카톡 포함) · 웹 = Web Share(되면) 아니면 클립보드에 복사.
 * 기존 Space 초대 공유(space/[id].tsx handleShareInviteCode)와 같은 방식이다.
 */
import { Platform, Share } from 'react-native';

/**
 * 공유 창을 연다 — 앱은 OS 공유 창, 웹은 Web Share(되면) 아니면 클립보드.
 * 기존 Space 초대 공유(space/[id].tsx handleShareInviteCode)와 같은 방식이다.
 * @param title   - 공유 제목
 * @param message - 보낼 글(링크 포함)
 */
export async function openShareSheet(title: string, message: string): Promise<void> {
  if (Platform.OS === 'web') {
    const nav = (globalThis as typeof globalThis & {
      navigator?: { share?: (d: { title: string; text: string }) => Promise<void>; clipboard?: { writeText: (s: string) => Promise<void> } };
    }).navigator;
    try {
      if (nav?.share) await nav.share({ title, text: message });
      else if (nav?.clipboard?.writeText) await nav.clipboard.writeText(message);
    } catch {
      // 사용자가 공유를 닫음 — 무시
    }
    return;
  }
  try {
    await Share.share({ message, title });
  } catch {
    // 사용자가 공유를 닫음 — 무시
  }
}
