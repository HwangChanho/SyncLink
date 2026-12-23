/**
 * lib/coupleInvite 시험 — 초대 코드 정리·링크·로그인 전 초대 보관.
 * AsyncStorage 는 jest.setup.js 의 공식 목으로 대체된다.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';
import { Platform } from 'react-native';
import {
  normalizeInviteCode, buildCoupleInviteUrl,
  savePendingInvite, readPendingInvite, clearPendingInvite,
  phoneBrowser, buildAppInstallUrl, takeInstallInvite,
} from '@/lib/coupleInvite';

jest.mock('expo-application', () => ({ getInstallReferrerAsync: jest.fn() }));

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

  describe('앱 받고 이어서 수락하기', () => {
    const os = Platform.OS;
    afterEach(() => { Platform.OS = os; });

    it('휴대폰 브라우저만 가려낸다', () => {
      expect(phoneBrowser('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe('ios');
      expect(phoneBrowser('Mozilla/5.0 (Linux; Android 15; SM-S921N)')).toBe('android');
      expect(phoneBrowser('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBeNull();
    });

    it('Android 는 앱이 없을 때 갈 Play 주소에 초대 코드를 싣는다', () => {
      const url = buildAppInstallUrl('android', '4K7P2Q');
      const fallback = decodeURIComponent(/browser_fallback_url=([^;]+)/.exec(url)?.[1] ?? '');
      expect(new URL(fallback).searchParams.get('referrer')).toBe('invite=4K7P2Q');
      expect(buildAppInstallUrl('ios', '4K7P2Q')).toContain('apps.apple.com');
    });

    it('Play 설치 정보의 코드는 한 번만 꺼내고 보관해 둔다', async () => {
      Platform.OS = 'android';
      jest.mocked(Application.getInstallReferrerAsync).mockResolvedValue('utm_source=x&invite=4K7P2Q');
      expect(await takeInstallInvite()).toBe('4K7P2Q');
      expect(await readPendingInvite()).toBe('4K7P2Q');
      expect(await takeInstallInvite()).toBeNull();
    });
  });
});
