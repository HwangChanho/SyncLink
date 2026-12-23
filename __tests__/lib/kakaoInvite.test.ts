/** kakaoInvite — 카톡 초대 카드: 보내는 내용과, 못 보낼 때 공유 창으로 넘어가게 false 를 주는지 */
import { Platform } from 'react-native';
import { sendKakaoInvite } from '@/lib/kakaoInvite';

const mockShare = jest.fn();
const mockReady = jest.fn();
jest.mock('@react-native-kakao/share', () => ({ shareFeedTemplate: (...a: unknown[]) => mockShare(...a) }));
jest.mock('@/services/authService', () => ({ isKakaoSdkReady: () => mockReady() }));

const CARD = { title: '지우님이 불렀어요', button: '수락하기', url: 'https://synclink.pages.dev/space/ABC123' };
const originalOS = Platform.OS;

beforeEach(() => {
  mockShare.mockReset().mockResolvedValue(undefined);
  mockReady.mockReset().mockReturnValue(true);
});
afterEach(() => { Platform.OS = originalOS; });

it('그림·제목·단추를 담고, 누르면 초대 링크가 열린다', async () => {
  await expect(sendKakaoInvite(CARD)).resolves.toBe(true);
  const { template, useWebBrowserIfKakaoTalkNotAvailable } = mockShare.mock.calls[0][0];
  const link = { webUrl: CARD.url, mobileWebUrl: CARD.url };
  expect(template.content).toMatchObject({ title: CARD.title, link });
  expect(template.content.imageUrl).toMatch(/^https:\/\//);
  expect(template.buttons).toEqual([{ title: CARD.button, link }]);
  expect(useWebBrowserIfKakaoTalkNotAvailable).toBe(false);
});

it('카카오톡이 없으면 false', async () => {
  mockShare.mockRejectedValue(new Error('KakaoTalk not available'));
  await expect(sendKakaoInvite(CARD)).resolves.toBe(false);
});

it('SDK 가 준비되지 않았으면 부르지 않는다(부르면 앱이 꺼진다)', async () => {
  mockReady.mockReturnValue(false);
  await expect(sendKakaoInvite(CARD)).resolves.toBe(false);
  expect(mockShare).not.toHaveBeenCalled();
});

it('웹에서는 부르지 않는다', async () => {
  Platform.OS = 'web';
  await expect(sendKakaoInvite(CARD)).resolves.toBe(false);
  expect(mockShare).not.toHaveBeenCalled();
});
