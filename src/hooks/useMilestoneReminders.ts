/**
 * useMilestoneReminders — 연결이 바뀔 때마다(연결·끊기·사귄 날·언어·날짜) 기념일 기기 알림을 다시 맞춘다.
 * 앱 뿌리에서 한 번만 쓴다. 연결을 아직 못 읽었으면(오프라인 등) 예약해 둔 것을 그대로 둔다.
 */
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { formatLocalDate } from '@/lib/coupleDays';
import { logError } from '@/lib/errorLogger';
import { syncMilestoneReminders } from '@/services/milestoneReminderService';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';

export function useMilestoneReminders(): void {
  const { t, i18n } = useTranslation();
  const ready = useCoupleStore((s) => s.state === 'ready');
  const couples = useCoupleStore((s) => s.couples);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  // 앞으로 올 때마다 연결을 다시 읽는다 → 내용이 같으면 다시 예약하지 않는다(날이 바뀌면 다시)
  const key = JSON.stringify([
    formatLocalDate(new Date()), i18n.language, couples.map((c) => [c.spaceId, c.startedOn, c.partner?.nickname]),
  ]);

  useEffect(() => {
    if (!isAuthenticated || !ready) return;
    syncMilestoneReminders(useCoupleStore.getState().couples, t).catch((error: unknown) => {
      void logError({ context: 'milestoneReminders.sync', error });
    });
  // eslint-disable-next-line react-hooks/exhaustive-deps -- t 는 언어가 바뀔 때 함께 바뀐다(key 에 들어 있다)
  }, [isAuthenticated, ready, key]);
}
