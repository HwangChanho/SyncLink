/**
 * useMilestoneReminders — 연결·언어가 바뀔 때와 앱이 앞으로 올 때마다 기념일 기기 알림을 다시 맞춘다.
 * 앞으로 올 때도 하는 까닭: 방금 알림을 허락했거나(허락 창이 닫히면 앞으로 온다), 상대가 기념일을 넣고 지웠을 수 있다.
 * 앱 뿌리에서 한 번만 쓴다. 연결을 아직 못 읽었으면(오프라인 등) 예약해 둔 것을 그대로 둔다.
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { useTranslation } from 'react-i18next';
import { logError } from '@/lib/errorLogger';
import { syncMilestoneReminders } from '@/services/milestoneReminderService';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';

export function useMilestoneReminders(): void {
  const { t, i18n } = useTranslation();
  const ready = useCoupleStore((s) => s.state === 'ready');
  const couples = useCoupleStore((s) => s.couples);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  // 연결은 앞으로 올 때마다 새 배열로 온다 → 내용이 같으면 두 번 하지 않는다
  const key = JSON.stringify([
    i18n.language, couples.map((c) => [c.spaceId, c.startedOn, c.partner?.nickname]),
  ]);

  useEffect(() => {
    if (!isAuthenticated || !ready) return undefined;
    const sync = () => {
      syncMilestoneReminders(useCoupleStore.getState().couples, t).catch((error: unknown) => {
        void logError({ context: 'milestoneReminders.sync', error });
      });
    };
    sync();
    const sub = AppState.addEventListener('change', (next) => { if (next === 'active') sync(); });
    return () => sub.remove();
  // eslint-disable-next-line react-hooks/exhaustive-deps -- t 는 언어가 바뀔 때 함께 바뀐다(key 에 들어 있다)
  }, [isAuthenticated, ready, key]);
}
