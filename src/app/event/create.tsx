/**
 * 새 일정(2.0) — 캘린더 «+ 일정» · 말로 넣기의 «고치기» · 할 일의 «일정으로 바꾸기»에서 온다.
 * 커플이면 바로 상대에게도 보인다(더보기 «나만 보기»를 켜면 나만).
 */
import { useEffect, useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { EventForm } from '@/components/couple/event/EventForm';
import { leaveEventScreen, loadCouple, showSaved } from '@/components/couple/event/eventScreen';
import { draftToInput, newDraft } from '@/lib/eventDraft';
import { createEvent } from '@/services/eventService';
import { trackFunnel } from '@/services/funnelService';
import { saveEventReminders } from '@/services/reminderService';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';
import { useTodoStore } from '@/stores/todoStore';
import { withWait } from '@/stores/waitStore';

export default function EventCreateScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{
    date?: string; title?: string; startAt?: string; endAt?: string;
    location?: string; allDay?: string; repeatType?: string; repeatWeekdays?: string;
    memo?: string; onlyMe?: string;
    /** 이 할 일을 일정으로 바꾸는 중 — 저장하면 할 일은 지운다 */
    todoId?: string;
  }>();
  const couple = useCoupleStore((s) => s.couple);
  /** 내가 정해 둔 기본 알림(없으면 10분 전) — 화면을 열 때 한 번만 쓴다 */
  const defaultReminders = useAuthStore((s) => s.user?.default_reminder_minutes) ?? [10];
  /** 화면을 열 때의 상대 — 쓰는 사이 알림을 눌러 상대가 바뀌어도 처음 상대에게 간다 */
  const [openedFor] = useState(() => couple?.spaceId ?? null);
  const [draft, setDraft] = useState(() => newDraft(params, defaultReminders));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    void trackFunnel('event_form_view:general');
    void loadCouple().catch(() => undefined);   // 못 읽으면 저장할 때 다시 읽는다
  }, []);

  const save = () => withWait(async () => {
    setBusy(true);
    setNotice(null);
    try {
      const now = await loadCouple();
      const mine = useCoupleStore.getState().couples.find((c) => c.spaceId === openedFor) ?? now;
      const event = await createEvent({
        ...draftToInput(draft),
        shareToSpaceIds: mine && !draft.onlyMe ? [mine.spaceId] : [],
      });
      showSaved(event);
      // 할 일에서 바꾼 것이면 원래 할 일을 지운다 — 못 지워도 일정은 이미 들어갔으니 그대로 닫는다
      if (params.todoId) await useTodoStore.getState().removeShared(params.todoId);
      await saveEventReminders(event, draft.reminders);
      leaveEventScreen();
    } catch {
      setNotice(t('couple.err_unknown'));
      setBusy(false);
    }
  });

  return (
    <EventForm
      title={t('event.new_title')}
      draft={draft}
      onChange={setDraft}
      isNew
      canHide={couple != null}
      busy={busy}
      notice={notice}
      onSave={() => { void save(); }}
      onBack={leaveEventScreen}
    />
  );
}
