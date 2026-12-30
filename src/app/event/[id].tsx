/**
 * 일정 보기·고치기(2.0) — 캘린더에서 누르거나 알림을 누르면 열린다.
 *
 * 읽기 화면을 따로 두지 않는다: 채워진 폼이 바로 열려 고치고 «저장»하면 끝(LEAD 12-20 «뷰도 여러 번 안 타게»).
 * 커플이 같이 보는 일정은 누가 넣었든 둘 다 고치고 지운다(LEAD 12-21 · DB 088). «나만 보기»는 넣은 사람만 바꾼다.
 * 반복 일정은 누른 회차의 날짜로 열리고, 고치면 모든 회차가 함께 바뀐다(회차 하나만 따로 바꾸는 표가 없다).
 */
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { Envelope } from '@/components/couple/CoupleArt';
import { CrayonScreen } from '@/components/couple/CrayonScreen';
import { EventForm } from '@/components/couple/event/EventForm';
import { leaveEventScreen, loadCouple, showSaved } from '@/components/couple/event/eventScreen';
import { CRAYON } from '@/constants/coupleTheme';
import { draftFromEvent, draftToInput, seriesTimes, type EventDraft } from '@/lib/eventDraft';
import { splitOccurrenceId } from '@/lib/recurrence';
import type { CoupleSummary } from '@/services/coupleService';
import { deleteEvent, getEventById, updateEvent } from '@/services/eventService';
import { getReminders, saveEventReminders } from '@/services/reminderService';
import { useEventStore } from '@/stores/eventStore';
import { withWait } from '@/stores/waitStore';
import type { Event } from '@/types';

/** 화면이 연 일정 */
interface Loaded {
  event: Event;
  couple: CoupleSummary | null;
  /** 열었을 때의 값 — 반복 회차를 얼마나 옮겼는지 셀 때 쓴다 */
  opened: EventDraft;
}

export default function EventScreen() {
  const { t } = useTranslation();
  const { id = '' } = useLocalSearchParams<{ id: string }>();
  const removeEvent = useEventStore((s) => s.removeEvent);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [draft, setDraft] = useState<EventDraft | null>(null);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    const { eventId, date } = splitOccurrenceId(id);
    setLoaded(null);
    setMissing(false);
    Promise.all([getEventById(eventId), getReminders(eventId)])
      .then(async ([event, reminders]) => {
        if (stale) return;
        const couple = await loadCouple(event.sharedSpaceIds);
        if (stale) return;
        const onlyMe = event.isOwn && couple != null && !event.sharedSpaceIds.includes(couple.spaceId);
        const opened = draftFromEvent(event, date, reminders.map((r) => r.minutesBefore), onlyMe);
        setLoaded({ event, couple, opened });
        setDraft(opened);
      })
      .catch(() => { if (!stale) setMissing(true); });   // 지워졌거나(상대가 지움) 못 읽음
    return () => { stale = true; };
  }, [id]);

  const save = useCallback(() => withWait(async () => {
    if (!loaded || !draft) return;
    const { event, couple, opened } = loaded;
    setBusy(true);
    setNotice(null);
    try {
      const saved = await updateEvent(event.id, {
        ...draftToInput(draft),
        ...seriesTimes(event.startAt, opened.startAt, draft),
        // 공유는 바꿨을 때만 — 커플 공간만 넣고 뺀다
        ...(couple && draft.onlyMe !== opened.onlyMe ? {
          shareToSpaceIds: draft.onlyMe
            ? event.sharedSpaceIds.filter((s) => s !== couple.spaceId)
            : [...event.sharedSpaceIds, couple.spaceId],
        } : {}),
      });
      showSaved(saved);
      await saveEventReminders(saved, draft.reminders);
      leaveEventScreen();
    } catch {
      setNotice(t('couple.err_unknown'));
      setBusy(false);
    }
  }), [loaded, draft, t]);

  const remove = useCallback(() => withWait(async () => {
    if (!loaded) return;
    setBusy(true);
    setNotice(null);
    try {
      await deleteEvent(loaded.event.id);
      removeEvent(loaded.event.id);
      leaveEventScreen();
    } catch {
      setNotice(t('couple.err_unknown'));
      setBusy(false);
    }
  }), [loaded, removeEvent, t]);

  if (!loaded || !draft) {
    return (
      <CrayonScreen title={t('event.title')} onBack={leaveEventScreen} testID="event-screen">
        <View style={styles.center}>
          {missing
            ? <><Envelope width={96} /><Text style={styles.text}>{t('event.not_found')}</Text></>
            : <ActivityIndicator color={CRAYON.coral} />}
        </View>
      </CrayonScreen>
    );
  }

  const { event, couple } = loaded;
  const canEdit = event.isOwn || (couple != null && event.sharedSpaceIds.includes(couple.spaceId));
  return (
    <EventForm
      key={id}
      title={t('event.title')}
      draft={draft}
      onChange={setDraft}
      byline={event.isOwn ? undefined : t('event.by', { name: couple?.partner?.nickname || event.ownerNickname })}
      isNew={false}
      isSeries={event.repeatType !== 'none'}
      canHide={event.isOwn && couple != null}
      readOnly={!canEdit}
      busy={busy}
      notice={notice}
      onSave={() => { void save(); }}
      onDelete={() => { void remove(); }}
      onBack={leaveEventScreen}
    />
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', gap: 16, paddingVertical: 80 },
  text: { fontSize: 15, color: CRAYON.inkSub, textAlign: 'center' },
});
