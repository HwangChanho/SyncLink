/**
 * useCoupleCall — 상대를 «부르기»: 24시간짜리 초대 코드를 받아 공유 창을 연다(2.0).
 * 시작 화면·홈·질문·그림·위치 화면이 같이 쓴다.
 *
 * @returns 부르기 함수 — 혼자인 커플일 때만 부른다. 코드를 못 받으면 한 줄로 알리고 false
 */
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { buildCoupleInviteUrl } from '@/lib/coupleInvite';
import { logError } from '@/lib/errorLogger';
import { openShareSheet } from '@/lib/shareSheet';
import { showAlert } from '@/lib/webAlert';
import { issueInviteCode } from '@/services/coupleService';
import { useAuthStore } from '@/stores/authStore';

export function useCoupleCall(): () => Promise<boolean> {
  const { t } = useTranslation();
  const nickname = useAuthStore((s) => s.user?.nickname ?? '');

  return useCallback(async () => {
    let code: string;
    try {
      code = await issueInviteCode();
    } catch (error) {
      logError({ context: 'couple.call', error });
      showAlert(t('couple.share_title'), t('couple.err_unknown'));
      return false;
    }
    await openShareSheet(
      t('couple.share_title'),
      t('couple.share_message', { name: nickname || t('couple.me'), link: buildCoupleInviteUrl(code), code }),
    );
    return true;
  }, [nickname, t]);
}
