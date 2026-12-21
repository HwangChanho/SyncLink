/**
 * useReminderSync — 로그인한 동안 기기 알림을 서버 일정과 맞춰 둔다(2.0 — 상대도 일정을 옮기고 지운다).
 * 앱을 켤 때 한 번, 앱으로 돌아올 때마다 한 번. 실패해도 앱 동작에는 영향이 없다(기록만).
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { logError } from '@/lib/errorLogger';
import { syncReminderSchedule } from '@/services/reminderService';
import { useAuthStore } from '@/stores/authStore';

/** 루트 레이아웃에서 한 번 부른다. */
export function useReminderSync(): void {
  const userId = useAuthStore((s) => s.user?.id ?? null);
  useEffect(() => {
    if (!userId) return;
    const sync = () => {
      syncReminderSchedule().catch((error: unknown) => { void logError({ context: 'reminder.sync', error }); });
    };
    sync();
    const sub = AppState.addEventListener('change', (next) => { if (next === 'active') sync(); });
    return () => sub.remove();
  }, [userId]);
}
