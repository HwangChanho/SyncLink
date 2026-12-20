/**
 * lib/coupleInvite 시험 — 초대 코드 정리·링크·로그인 전 초대 보관.
 * AsyncStorage 는 jest.setup.js 의 공식 목으로 대체된다.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  normalizeInviteCode, buildCoupleInviteUrl,
  savePendingInvite, readPendingInvite, clearPendingInvite,
} from '@/lib/coupleInvite';

describe('coupleInvite', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  describe('normalizeInviteCode', () => {
    it('소문자·공백·하이픈을 정리한다', () => {
      expect(normalizeInviteCode(' 4k7p-2q ')).toBe('4K7P2Q');
    });

    it('6자 영숫자가 아니면 null', () => {
      expect(normalizeInviteCode('ABC')).toBeNull();
      expect(normalizeInviteCode('ABCDEFG')).toBeNull();
      expect(normalizeInviteCode('ABC!23')).toBeNull();
      expect(normalizeInviteCode(null)).toBeNull();
    });
  });

  describe('buildCoupleInviteUrl', () => {
    it('기존 초대 링크와 같은 형식', () => {
      expect(buildCoupleInviteUrl('4K7P2Q', 'https://synclink.pages.dev/')).toBe('https://synclink.pages.dev/space/4K7P2Q');
    });
  });

  describe('로그인 전 초대 보관', () => {
    it('보관 → 읽기 → 지우기', async () => {
      await savePendingInvite('4k7p2q');
      expect(await readPendingInvite()).toBe('4K7P2Q');
      await clearPendingInvite();
      expect(await readPendingInvite()).toBeNull();
    });

    it('형식이 아닌 코드는 보관하지 않는다', async () => {
      await savePendingInvite('bad');
      expect(await readPendingInvite()).toBeNull();
    });
  });
});
