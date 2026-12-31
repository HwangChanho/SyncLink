/**
 * 일정 보기·고치기(2.0) — 캘린더에서 누르거나 알림을 누르면 열린다.
 *
 * 읽기 화면을 따로 두지 않는다: 채워진 폼이 바로 열려 고치고 «저장»하면 끝(LEAD 12-20 «뷰도 여러 번 안 타게»).
 * 상대가 넣은 일정은 «물어보고» 바꾸거나 지운다 — 상대가 좋다고 해야 바뀐다(LEAD 12-31 · DB 111·113). 내 알림은 바로 바뀐다.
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
import { changedFields } from '@/lib/eventChange';
import { draftFromEvent, draftToInput, seriesTimes, type EventDraft } from '@/lib/eventDraft';
import { splitOccurrenceId } from '@/lib/recurrence';
import type { CoupleSummary } from '@/services/coupleService';
import { PlanGoneError, PlanLimitError } from '@/services/datePlanService';
import { askEventChange } from '@/services/eventChangeService';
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

  /** 묻기에 실패했을 때의 한 줄 */
  const askFailed = useCallback((error: unknown) => {
    let key = 'couple.err_unknown';
    if (error instanceof PlanLimitError) key = 'couple.plan_limit';
    if (error instanceof PlanGoneError) key = 'event.not_found';
    setNotice(t(key));
    setBusy(false);
  }, [t]);

  /** 상대 일정의 저장 — 바뀐 칸만 묻고, 내 알림은 바로 바꾼다. 바뀐 칸이 없으면 묻지 않는다 */
  const askSave = useCallback(() => withWait(async () => {
    if (!loaded?.couple || !draft) return;
    const { event, couple, opened } = loaded;
    setBusy(true);
    setNotice(null);
    try {
      const patch = changedFields(event.startAt, opened, draft);
      if (patch) await askEventChange(couple.spaceId, event.id, patch);
      await saveEventReminders(event, draft.reminders);
      leaveEventScreen();
    } catch (error) { askFailed(error); }
  }), [loaded, draft, askFailed]);

  /** 상대 일정의 지우기 — 지워도 되는지 묻는다 */
  const askRemove = useCallback(() => withWait(async () => {
    if (!loaded?.couple) return;
    setBusy(true);
    setNotice(null);
    try {
      await askEventChange(loaded.couple.spaceId, loaded.event.id, null);
      leaveEventScreen();
    } catch (error) { askFailed(error); }
  }), [loaded, askFailed]);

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
  const partnerName = couple?.partner?.nickname || event.ownerNickname;
  return (
    <EventForm
      key={id}
      title={t('event.title')}
      draft={draft}
      onChange={setDraft}
      byline={event.isOwn ? undefined : t('event.by', { name: partnerName })}
      isNew={false}
      isSeries={event.repeatType !== 'none'}
      canHide={event.isOwn && couple != null}
      readOnly={!canEdit}
      busy={busy}
      notice={notice}
      ask={event.isOwn ? undefined : { name: partnerName, changed: changedFields(event.startAt, loaded.opened, draft) !== null }}
      onSave={() => { void (event.isOwn ? save() : askSave()); }}
      onDelete={() => { void (event.isOwn ? remove() : askRemove()); }}
      onBack={leaveEventScreen}
    />
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center', gap: 16, paddingVertical: 80 },
  text: { fontSize: 15, color: CRAYON.inkSub, textAlign: 'center' },
});
