/**
 * 웹의 초대 보내기 — 공유 창이 없으면 클립보드에 복사하고, 복사했다는 것을 부른 쪽에 알린다(true).
 * 알리지 않으면 «부르기»를 눌러도 아무 일도 없는 것처럼 보인다(12-24 확인).
 */
import { Platform } from 'react-native';
import { openShareSheet } from '@/lib/shareSheet';

const realOS = Platform.OS;
const realNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');

/** 브라우저의 navigator 를 바꿔 끼운다 */
function setNavigator(value: unknown): void {
  Object.defineProperty(globalThis, 'navigator', { value, configurable: true, writable: true });
}

beforeEach(() => { Platform.OS = 'web'; });
afterEach(() => {
  Platform.OS = realOS;
  if (realNavigator) Object.defineProperty(globalThis, 'navigator', realNavigator);
});

describe('openShareSheet(웹)', () => {
  it('공유 창이 없으면 복사하고 true', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined);
    setNavigator({ clipboard: { writeText } });
    await expect(openShareSheet('제목', '글')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('글');
  });

  it('공유 창이 있으면 그것을 쓰고 false', async () => {
    const share = jest.fn().mockResolvedValue(undefined);
    const writeText = jest.fn();
    setNavigator({ share, clipboard: { writeText } });
    await expect(openShareSheet('제목', '글')).resolves.toBe(false);
    expect(share).toHaveBeenCalled();
    expect(writeText).not.toHaveBeenCalled();
  });

  it('공유를 닫거나 복사가 막히면 false(복사했다고 하지 않는다)', async () => {
    setNavigator({ clipboard: { writeText: jest.fn().mockRejectedValue(new Error('막힘')) } });
    await expect(openShareSheet('제목', '글')).resolves.toBe(false);
  });
});
