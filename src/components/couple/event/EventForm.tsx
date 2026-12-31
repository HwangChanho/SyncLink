/**
 * EventForm — 일정 화면 하나(만들기 = 빈 칸 · 보기/고치기 = 채워진 칸). 2.0 크레용.
 *
 * 화면 원칙(LEAD 12-20 «글은 적게 · 뷰도 여러 번 안 타게»):
 *   - 처음 보이는 것은 제목 · 하루 종일 · 시작 · 끝 · 며칠 동안 · 색 · «저장» 뿐
 *   - «더보기»에 반복 · 장소 · 알림 · 메모 · 나만 보기. 이미 적힌 것이 있으면 처음부터 펼쳐 둔다
 *   - 일정을 누르면 읽기 화면을 거치지 않고 바로 이 화면이 열린다
 * 서버는 부르지 않는다 — 부르는 쪽(app/event/create · app/event/[id])이 저장·지우기를 맡는다.
 */
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { NO_WEB_OUTLINE, Text, TextInput } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonChip } from '@/components/couple/CrayonChip';
import { CrayonRow } from '@/components/couple/CrayonRow';
import { CrayonScreen } from '@/components/couple/CrayonScreen';
import { CrayonSheet } from '@/components/couple/CrayonSheet';
import { CrayonSwitch } from '@/components/couple/CrayonSwitch';
import { DashedLine } from '@/components/couple/DashedLine';
import { CRAYON, CRAYON_DISPLAY_FONT, SETTINGS_CARD } from '@/constants/coupleTheme';
import {
  activeWeekdays, MAX_SPAN_DAYS, spanDays, toggleWeekday, withAllDay, withDays, withEnd, withStart, type EventDraft, type RepeatChoice,
} from '@/lib/eventDraft';
import { presetLabel, REMINDER_PRESETS } from '@/services/reminderService';
import { ColorPicker } from './ColorPicker';
import { DaysRow } from './DaysRow';
import { PlaceField } from './PlaceField';
import { WhenRow } from './WhenRow';

type IconName = keyof typeof Ionicons.glyphMap;

const REPEAT_LABELS: { value: RepeatChoice; key: string }[] = [
  { value: 'none', key: 'time.no_repeat' },
  { value: 'daily', key: 'time.daily' },
  { value: 'weekly', key: 'time.weekly' },
  { value: 'monthly', key: 'time.monthly' },
  { value: 'yearly', key: 'time.annual' },
];

export interface EventFormProps {
  /** 머리 제목(«새 일정» · «일정») */
  title: string;
  draft: EventDraft;
  onChange: (draft: EventDraft) => void;
  /** 넣은 사람 한 줄(상대가 넣은 일정만) */
  byline?: string | undefined;
  /** 새 일정이면 제목 칸에 바로 글을 쓴다 */
  isNew: boolean;
  /** 이미 저장된 반복 일정 — 고치기·지우기가 모든 회차에 미친다고 알린다 */
  isSeries?: boolean | undefined;
  /** «나만 보기» 줄을 보일지(커플이고 내가 넣은 일정) */
  canHide: boolean;
  /** 보기만(상대 커플이 아닌 공유 일정) — 저장·지우기도 없다 */
  readOnly?: boolean | undefined;
  /** 상대가 넣은 일정 — 저장·지우기가 «물어보기»가 된다. changed = 물어볼 것이 있나(내 알림만 바꿨으면 그냥 저장) */
  ask?: { name: string; changed: boolean } | undefined;
  /** 저장·지우기 중 */
  busy: boolean;
  /** 저장 버튼 위 한 줄 안내(실패) */
  notice: string | null;
  onSave: () => void;
  /** 있으면 맨 아래 «삭제»(한 번 묻는다) */
  onDelete?: (() => void) | undefined;
  onBack: () => void;
}

export function EventForm({
  title, draft, onChange, byline, isNew, isSeries, canHide, readOnly, ask, busy, notice, onSave, onDelete, onBack,
}: EventFormProps) {
  const { t } = useTranslation();
  /** 접힌 칸에 적힌 것이 있으면 숨기지 않는다(알림은 기본으로 켜져 있어 세지 않는다) */
  const [more, setMore] = useState(
    () => draft.repeat !== 'none' || draft.location !== '' || draft.memo !== '' || draft.onlyMe,
  );
  const [asking, setAsking] = useState(false);
  const set = (patch: Partial<EventDraft>) => onChange({ ...draft, ...patch });

  /** 알림 칩 — 정해진 다섯 개 + 예전에 직접 적어 둔 값 */
  const reminderChoices = [...new Set<number>([...REMINDER_PRESETS, ...draft.reminders])].sort((a, b) => a - b);
  const toggleReminder = (minutes: number) => set({
    reminders: draft.reminders.includes(minutes)
      ? draft.reminders.filter((m) => m !== minutes)
      : [...draft.reminders, minutes],
  });

  return (
    <CrayonScreen title={title} onBack={onBack} testID="event-form">
      <View style={[styles.fields, readOnly && styles.locked]}>
        <CrayonBox seed={201} style={styles.titleBox}>
          <TextInput
            value={draft.title}
            onChangeText={(v) => set({ title: v })}
            placeholder={t('event.what')}
            placeholderTextColor={CRAYON.inkSub}
            accessibilityLabel={t('event.what')}
            style={[styles.titleInput, NO_WEB_OUTLINE]}
            autoFocus={isNew && draft.title === ''}
            returnKeyType="done"
            maxLength={200}
            testID="event-title"
          />
        </CrayonBox>
        {byline && (
          <View style={styles.byline}>
            <View style={styles.dot} />
            <Text style={styles.small}>{byline}</Text>
          </View>
        )}

        <CrayonBox seed={202} style={SETTINGS_CARD}>
          <CrayonRow
            icon={<Icon name="sunny-outline" />}
            label={t('event.form.all_day')}
            right={(
              <CrayonSwitch value={draft.allDay} onChange={(v) => onChange(withAllDay(draft, v))} label={t('event.form.all_day')} testID="event-all-day" />
            )}
          />
          <WhenRow
            label={t('event.form.start')}
            value={draft.startAt}
            allDay={draft.allDay}
            onPick={(d) => onChange(withStart(draft, d))}
            testID="event-start"
          />
          <WhenRow
            label={t('event.form.end')}
            value={draft.endAt}
            allDay={draft.allDay}
            min={draft.startAt}
            onPick={(d) => onChange(withEnd(draft, d))}
            testID="event-end"
          />
          <DaysRow days={spanDays(draft)} max={MAX_SPAN_DAYS} onChange={(n) => onChange(withDays(draft, n))} />
        </CrayonBox>

        <ColorPicker value={draft.color} mine={byline === undefined} onPick={(color) => set({ color })} />

        {!more ? (
          <Pressable onPress={() => setMore(true)} style={styles.link} accessibilityRole="button" testID="event-more">
            <Text style={styles.linkText}>{t('common.more_options')}</Text>
            <Ionicons name="chevron-down" size={16} color={CRAYON.inkSub} />
          </Pressable>
        ) : (
          <CrayonBox seed={203} style={styles.moreBox}>
            <Section icon="repeat-outline" label={t('event.form.repeat')}>
              <View style={styles.chips} accessibilityRole="radiogroup">
                {REPEAT_LABELS.map(({ value, key }) => (
                  <CrayonChip key={value} label={t(key)} on={draft.repeat === value} onPress={() => set({ repeat: value })} testID={`event-repeat-${value}`} />
                ))}
              </View>
              {draft.repeat === 'weekly' && (
                <View style={styles.week}>
                  {(t('time.week_days', { returnObjects: true }) as string[]).map((name, day) => (
                    <CrayonChip
                      key={name}
                      round
                      role="checkbox"
                      label={name}
                      on={activeWeekdays(draft).includes(day)}
                      onPress={() => onChange(toggleWeekday(draft, day))}
                      testID={`event-weekday-${day}`}
                    />
                  ))}
                </View>
              )}
            </Section>

            <View style={[styles.lineSection, styles.placeSection]}>
              <View style={styles.placeIcon}><Icon name="location-outline" /></View>
              <PlaceField value={draft.location} onChange={(v) => set({ location: v })} />
              <DashedLine />
            </View>

            <Section icon="notifications-outline" label={t('reminder.title')}>
              <View style={styles.chips}>
                {reminderChoices.map((m) => (
                  <CrayonChip key={m} role="checkbox" label={presetLabel(m, t)} on={draft.reminders.includes(m)} onPress={() => toggleReminder(m)} testID={`event-reminder-${m}`} />
                ))}
              </View>
            </Section>

            <View style={styles.lineSection}>
              <Icon name="create-outline" />
              <TextInput
                value={draft.memo}
                onChangeText={(v) => set({ memo: v })}
                placeholder={t('event.form.memo')}
                placeholderTextColor={CRAYON.inkSub}
                accessibilityLabel={t('event.form.memo')}
                style={[styles.memo, NO_WEB_OUTLINE]}
                multiline
                maxLength={2000}
                testID="event-memo"
              />
              {canHide && <DashedLine />}
            </View>

            {canHide && (
              <CrayonRow
                icon={<Icon name="lock-closed-outline" />}
                label={t('event.form.only_me')}
                right={<CrayonSwitch value={draft.onlyMe} onChange={(v) => set({ onlyMe: v })} label={t('event.form.only_me')} testID="event-only-me" />}
                last
              />
            )}
          </CrayonBox>
        )}
      </View>

      {!readOnly && (
        <>
          {isSeries && <Text style={[styles.small, styles.center]}>{t('event.repeat_all')}</Text>}
          {ask?.changed && <Text style={[styles.small, styles.center]} testID="event-ask-note">{t('event.ask_note', { name: ask.name })}</Text>}
          {notice && <Text style={[styles.small, styles.center, styles.error]} testID="event-notice">{notice}</Text>}
          <CrayonButton label={t(ask?.changed ? 'event.ask_save' : 'common.save')} onPress={onSave} disabled={draft.title.trim() === ''} loading={busy} testID="event-save" />
          {onDelete && (
            <Pressable onPress={() => setAsking(true)} disabled={busy} style={styles.link} accessibilityRole="button" testID="event-delete">
              <Text style={[styles.linkText, styles.error]}>{t('common.delete')}</Text>
            </Pressable>
          )}
        </>
      )}

      <CrayonSheet visible={asking} onClose={() => setAsking(false)} testID="event-delete-sheet">
        <Text style={styles.ask}>{ask ? t('event.ask_delete', { name: ask.name }) : t('event.delete_ask')}</Text>
        {isSeries && <Text style={[styles.small, styles.center]}>{t('event.delete_all')}</Text>}
        <CrayonButton
          label={t(ask ? 'event.ask_send' : 'common.delete')}
          variant={ask ? 'primary' : 'danger'}
          onPress={() => { setAsking(false); onDelete?.(); }}
          testID="event-delete-confirm"
        />
        <Pressable onPress={() => setAsking(false)} style={styles.link} accessibilityRole="button">
          <Text style={styles.linkText}>{t('common.cancel')}</Text>
        </Pressable>
      </CrayonSheet>
    </CrayonScreen>
  );
}

function Icon({ name }: { name: IconName }) {
  return <Ionicons name={name} size={20} color={CRAYON.inkSub} />;
}

/** 그림 + 이름, 아래에 고르는 칸 */
function Section({ icon, label, children }: { icon: IconName; label: string; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionHead}>
        <Icon name={icon} />
        <Text style={styles.sectionLabel}>{label}</Text>
      </View>
      {children}
      <DashedLine />
    </View>
  );
}

const styles = StyleSheet.create({
  fields: { gap: 14 },
  locked: { pointerEvents: 'none' },
  titleBox: { paddingHorizontal: 16, paddingVertical: 6 },
  titleInput: { minHeight: 52, padding: 0, fontFamily: CRAYON_DISPLAY_FONT, fontSize: 26, color: CRAYON.ink },
  byline: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  // 상대 자리 색(하늘) — 캘린더의 점과 같다
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: CRAYON.sky },
  small: { fontSize: 13, color: CRAYON.inkSub },
  center: { textAlign: 'center' },
  error: { color: CRAYON.danger },
  link: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  linkText: { fontSize: 15, color: CRAYON.inkSub },
  moreBox: { paddingHorizontal: 16, paddingVertical: 4 },
  section: { gap: 10, paddingVertical: 14 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  sectionLabel: { fontSize: 16, color: CRAYON.ink },
  lineSection: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingTop: 14, paddingBottom: 6 },
  placeSection: { paddingTop: 6 },
  // 후보가 아래로 늘어나도 그림은 입력칸(높이 44) 옆에
  placeIcon: { height: 44, justifyContent: 'center' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  week: { flexDirection: 'row', justifyContent: 'space-between' },
  memo: { flex: 1, minHeight: 72, padding: 0, fontSize: 16, lineHeight: 22, color: CRAYON.ink, textAlignVertical: 'top' },
  ask: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 24, color: CRAYON.ink, textAlign: 'center' },
});
