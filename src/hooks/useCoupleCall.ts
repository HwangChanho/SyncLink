/**
 * useCoupleCall — 아직 혼자인 커플이 상대를 «부르기»(공유 창에 초대 링크·코드) — 질문 탭·홈에서 같이 쓴다(2.0).
 *
 * 시작 화면(/couple/start)은 공간을 막 만든 직후의 코드를 써야 해서 이 훅을 쓰지 않고 직접 연다.
 * @returns 부르기 함수(커플이 아직 없으면 아무것도 하지 않는다)
 */
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { buildCoupleInviteUrl } from '@/lib/coupleInvite';
import { openShareSheet } from '@/lib/shareSheet';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';

export function useCoupleCall(): () => Promise<void> {
  const { t } = useTranslation();
  const nickname = useAuthStore((s) => s.user?.nickname ?? '');
  const code = useCoupleStore((s) => s.couple?.inviteCode ?? null);

  return useCallback(async () => {
    if (!code) return;
    await openShareSheet(
      t('couple.share_title'),
      t('couple.share_message', { name: nickname || t('couple.me'), link: buildCoupleInviteUrl(code), code }),
    );
  }, [code, nickname, t]);
}
