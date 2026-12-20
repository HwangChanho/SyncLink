/**
 * usePushLocaleSync — 로그인한 동안 앱 언어를 서버(users.locale)에 맞춰 둔다(2.0).
 *
 * 왜: 콕 찌르기 같은 서버 알림은 서버가 문구를 만든다 — 받는 사람 언어를 서버가 알아야 4개 언어로 보낼 수 있다.
 * 언제: 로그인 사용자가 바뀌거나 언어를 바꿀 때마다 한 번(세션당 대개 한 번). 실패해도 앱 동작에는 영향 없음(기록만).
 */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/stores/authStore';
import { savePushLocale } from '@/services/notificationService';
import { logError } from '@/lib/errorLogger';

/** 루트 레이아웃에서 한 번 부른다. */
export function usePushLocaleSync(): void {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const { i18n } = useTranslation();
  const language = i18n.language;

  useEffect(() => {
    if (!userId || !language) return;
    savePushLocale(language).catch((error: unknown) => {
      void logError({ context: 'pushLocale.save', error });
    });
  }, [userId, language]);
}
