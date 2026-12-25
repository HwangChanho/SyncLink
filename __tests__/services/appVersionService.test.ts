/** 강제 업데이트 판정 — 낮을 때만 막고, 확인하지 못하면 절대 막지 않는다 */
import { isOlder, mustUpdateApp } from '@/services/appVersionService';
import { wallCopy } from '@/components/common/UpdateWall';

jest.mock('expo-application', () => ({ nativeApplicationVersion: '2.1.0' }));

/** 최소 버전 파일의 응답을 흉내 낸다 */
const answer = (body: unknown, ok = true) => {
  global.fetch = jest.fn().mockResolvedValue({ ok, json: async () => body }) as unknown as typeof fetch;
};

describe('isOlder', () => {
  it.each([
    ['2.0.1', '2.1.0', true], ['2.9.0', '2.10.0', true], ['2.1', '2.1.1', true],
    ['2.1.0', '2.1.0', false], ['2.1.0', '2.1', false], ['2.2.0', '2.1.9', false], ['10.0.0', '9.9.9', false],
    [null, '2.1.0', false], ['2.1.0', undefined, false], ['2.1.0', '<html>', false], ['2.1.0', '', false],
  ])('%s < %s → %s', (a, b, expected) => {
    expect(isOlder(a, b)).toBe(expected);
  });
});

describe('mustUpdateApp (이 앱 = 2.1.0, iOS)', () => {
  it('최소 버전보다 낮으면 막는다', async () => {
    answer({ ios: '2.2.0', android: '1.0.0' });
    expect(await mustUpdateApp()).toBe(true);
  });
  it('같으면 막지 않는다 · 다른 플랫폼 값은 보지 않는다', async () => {
    answer({ ios: '2.1.0', android: '9.0.0' });
    expect(await mustUpdateApp()).toBe(false);
  });
  it('서버 오류·이상한 내용·인터넷 끊김이면 막지 않는다', async () => {
    answer({ ios: '9.0.0' }, false);
    expect(await mustUpdateApp()).toBe(false);
    answer(null);
    expect(await mustUpdateApp()).toBe(false);
    global.fetch = jest.fn().mockRejectedValue(new Error('offline')) as unknown as typeof fetch;
    expect(await mustUpdateApp()).toBe(false);
  });
});

it('기기 언어에 맞는 글 — 모르는 언어는 영어', () => {
  expect(wallCopy('ko-KR').button).toBe('업데이트');
  expect(wallCopy('zh-Hans-CN').button).toBe('更新');
  expect(wallCopy('fr-FR').button).toBe('Update');
});
