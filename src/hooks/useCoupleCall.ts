/**
 * useCoupleCall — 상대를 «부르기»: 7일짜리 초대 코드를 받아 카톡 카드로 보낸다(2.0).
 * 카카오톡이 없거나 «다른 앱으로 보내기»면 폰 공유 창을 연다.
 * 시작 화면·홈·질문·그림·위치 화면과 «새 상대 부르기»(PartnerSheet)가 같이 쓴다.
 *
 * 이름이 이메일 앞부분뿐이면 먼저 «상대에게 보일 이름»을 묻는다(닫으면 부르지 않는다).
 * @returns 부르기 함수(otherApp = 카톡 카드를 건너뛰고 공유 창) — 코드를 못 받으면 한 줄로 알리고 false
 */
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { buildCoupleInviteUrl } from '@/lib/coupleInvite';
import { sendKakaoInvite } from '@/lib/kakaoInvite';
import { logError } from '@/lib/errorLogger';
import { openShareSheet } from '@/lib/shareSheet';
import { showAlert } from '@/lib/webAlert';
import { CoupleInviteError, issueInviteCode } from '@/services/coupleService';
import { trackFunnel } from '@/services/funnelService';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';
import { useMyNameStore } from '@/stores/myNameStore';
import { withWait } from '@/stores/waitStore';

export function useCoupleCall(): (otherApp?: boolean) => Promise<boolean> {
  const { t } = useTranslation();

  return useCallback(async (otherApp = false) => {
    if (!await useMyNameStore.getState().ensure()) return false;
    let code: string;
    try {
      code = await withWait(() => issueInviteCode(t('couple.space_default_name')));
    } catch (error) {
      const full = error instanceof CoupleInviteError && error.code === 'couple_limit';
      if (!full) logError({ context: 'couple.call', error });
      showAlert(t('couple.share_title'), t(full ? 'couple.err_couple_limit' : 'couple.err_unknown'));
      return false;
    }
    void trackFunnel('invite_call', { always: true });
    // 이미 상대가 있는 사람이면 부르는 자리가 방금 생겼다 → 알아야 «○○님이 맞나요?»를 물을 수 있다
    if (!useCoupleStore.getState().waiting) void useCoupleStore.getState().refresh();
    const name = useAuthStore.getState().user?.nickname || t('couple.me'); // 방금 정한 이름까지
    const link = buildCoupleInviteUrl(code);
    const sent = !otherApp && await sendKakaoInvite({ title: t('couple.accept_title', { name }), button: t('couple.card_accept'), url: link });
    if (!sent && await openShareSheet(t('couple.share_title'), t('couple.share_message', { name, link, code }))) {
      showAlert(t('couple.share_title'), t('couple.share_copied'));
    }
    return true;
  }, [t]);
}
