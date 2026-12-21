/**
 * useCoupleExport — «내보내기» 버튼 하나의 진행·결과(연결 끊기 화면과 지난 기록 화면이 같이 쓴다).
 *
 * @param spaceId - 커플 공간 id
 * @returns run = 내보내기 시작 · progress = 진행 중이면 «3 / 142»(사진이 없으면 «…»), 아니면 null ·
 *          notice = 끝난 뒤 한 줄(성공이면 null — 공유 창이 결과를 대신 보여 준다)
 */
import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { logError } from '@/lib/errorLogger';
import type { SupportedLocale } from '@/lib/i18n';
import { AlbumDeniedError, exportCouple } from '@/services/coupleExportService';
import { useAuthStore } from '@/stores/authStore';

export function useCoupleExport(spaceId: string): { run: () => Promise<void>; progress: string | null; notice: string | null } {
  const { t, i18n } = useTranslation();
  const myName = useAuthStore((s) => s.user?.nickname ?? '');
  const [progress, setProgress] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const run = useCallback(async () => {
    setNotice(null);
    setProgress('…');
    try {
      const failed = await exportCouple({
        spaceId,
        myName,
        locale: (i18n.language ?? 'ko').slice(0, 2) as SupportedLocale,
        t,
        onProgress: (done, total) => setProgress(`${done} / ${total}`),
      });
      if (failed > 0) setNotice(t('couple.export_partial', { n: failed }));
    } catch (error) {
      if (error instanceof AlbumDeniedError) {
        setNotice(t('couple.export_denied'));
      } else {
        logError({ context: 'couple.export', error });
        setNotice(t('couple.err_unknown'));
      }
    } finally {
      setProgress(null);
    }
  }, [spaceId, myName, i18n.language, t]);

  return { run, progress, notice };
}
