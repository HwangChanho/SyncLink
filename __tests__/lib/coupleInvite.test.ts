/**
 * lib/coupleInvite 시험 — 초대 코드 정리·링크·로그인 전 초대 보관.
 * AsyncStorage 는 jest.setup.js 의 공식 목으로 대체된다.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Application from 'expo-application';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { Platform } from 'react-native';
import {
  normalizeInviteCode, buildCoupleInviteUrl,
  savePendingInvite, readPendingInvite, clearPendingInvite,
  phoneBrowser, buildAppInstallUrl, takeInstallInvite, inviteCodeFromUrl, readClipboardInvite,
} from '@/lib/coupleInvite';

jest.mock('expo-application', () => ({ getInstallReferrerAsync: jest.fn() }));
jest.mock('expo-modules-core', () => ({ ...jest.requireActual('expo-modules-core'), requireOptionalNativeModule: jest.fn() }));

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
      expect(await takeInstallInvite(true)).toBe('4K7P2Q');
      expect(await readPendingInvite()).toBe('4K7P2Q');
      expect(await takeInstallInvite(true)).toBeNull();
    });

    describe('iPhone — 복사해 둔 초대 링크', () => {
      const read = jest.fn();
      /** 복사된 것에 링크가 있는 앱(2.2.1~) */
      const clipboard = (hasLink: boolean) => {
        jest.mocked(requireOptionalNativeModule).mockReturnValue({ hasClipboardLink: () => hasLink, readClipboardLink: read });
      };
      beforeEach(() => { Platform.OS = 'ios'; read.mockReset().mockResolvedValue('https://synclink.pages.dev/space/4K7P2Q'); });

      it('첫 실행에 한 번만 읽고 보관한다', async () => {
        clipboard(true);
        expect(await takeInstallInvite(false)).toBe('4K7P2Q');
        expect(await readPendingInvite()).toBe('4K7P2Q');
        expect(await takeInstallInvite(false)).toBeNull();
        expect(read).toHaveBeenCalledTimes(1);
      });

      it('링크가 없으면 읽지 않는다(허용 창이 뜨지 않는다)', async () => {
        clipboard(false);
        expect(await takeInstallInvite(false)).toBeNull();
        expect(read).not.toHaveBeenCalled();
      });

      it('로그인된 채 업데이트한 회원에게는 묻지 않고, 나중에 로그아웃해도 묻지 않는다', async () => {
        clipboard(true);
        expect(await takeInstallInvite(true)).toBeNull();
        expect(await takeInstallInvite(false)).toBeNull();
        expect(read).not.toHaveBeenCalled();
      });

      it('링크로 먼저 온 초대를 닫은 뒤에는 복사된 링크에서 되살리지 않는다', async () => {
        clipboard(true);
        await savePendingInvite('4K7P2Q');
        await clearPendingInvite();
        expect(await takeInstallInvite(false)).toBeNull();
        expect(read).not.toHaveBeenCalled();
      });

      it('거절했거나 부품이 없는 옛 앱이면 null', async () => {
        clipboard(true);
        read.mockResolvedValue(null);
        expect(await readClipboardInvite()).toBeNull();
        jest.mocked(requireOptionalNativeModule).mockReturnValue({ installSource: 'app_store' });
        expect(await readClipboardInvite()).toBeNull();
      });
    });

    it('우리 초대 주소에서만 코드를 꺼낸다', () => {
      expect(inviteCodeFromUrl('https://synclink.pages.dev/space/join/4k7p2q?x=1')).toBe('4K7P2Q');
      expect(inviteCodeFromUrl('https://example.com/space/4K7P2Q')).toBeNull();
      expect(inviteCodeFromUrl('https://synclink.pages.dev/get')).toBeNull();
      expect(inviteCodeFromUrl(null)).toBeNull();
    });
  });
});
