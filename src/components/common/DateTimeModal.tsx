/**
 * DateTimeModal — cross-platform modal that lets users freely edit
 * year / month / day / hour / minute on a single screen.
 *
 * Problem it solves (iOS):
 *   `@react-native-community/datetimepicker` in spinner mode closes the
 *   wrapper after each scroll event, making it hard to change multiple
 *   fields in one interaction. On iOS 14+ the native inline pickers
 *   mount/unmount on state transitions which breaks continuous editing.
 *
 * Solution:
 *   Render both the date and time pickers inside a single controlled
 *   Modal. Local state buffers edits until the user taps 저장; 취소
 *   discards. Modal never auto-closes on field change.
 *
 * Platform note:
 *   Android 는 DateTimeModal.android.tsx 를 쓴다(OS 창을 하나씩 연다).
 *   On web this component is not used — create.tsx uses the native
 *   `<input type="datetime-local">` control instead. The module is
 *   still safe to import on web: it simply won't render (<Modal> no-op).
 *
 * @example
 *   const [open, setOpen] = useState(false);
 *   <DateTimeModal
 *     visible={open}
 *     initialValue={startAt}
 *     allDay={allDay}
 *     minimumDate={undefined}
 *     onCancel={() => setOpen(false)}
 *     onConfirm={(d) => { setStartAt(d); setOpen(false); }}
 *   />
 */

import { useEffect, useState } from 'react';
import { View, Pressable, StyleSheet } from 'react-native';
import DateTimePicker, {
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonSheet } from '@/components/couple/CrayonSheet';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';

/** iOS 달력에 넘길 지역 — 안 넘기면 기기 언어로 나와, 앱 언어를 따로 고른 사람에게 말이 섞인다 */
const PICKER_LOCALE: Record<string, string> = { ko: 'ko-KR', en: 'en-US', ja: 'ja-JP', zh: 'zh-CN' };

// ─── Props ────────────────────────────────────────────────────────────────────

export interface DateTimeModalProps {
  /** When true, the modal is visible. */
  visible: boolean;
  /** Date the modal opens with. Updated to this value every time `visible` toggles true. */
  initialValue: Date;
  /**
   * When true, only the date (year/month/day) picker is shown — the time picker is hidden.
   * Used for all-day events where time has no meaning.
   */
  allDay?: boolean;
  /**
   * Optional lower bound. If the current value is before this date, the picker clamps.
   * Used for end-time pickers to prevent selecting a time before the start.
   */
  minimumDate?: Date;
  /** Called when the user taps 취소 (cancel) or the backdrop. */
  onCancel: () => void;
  /** Called when the user taps 저장 (save) with the final selected Date. */
  onConfirm: (selected: Date) => void;
}

// ─── Component ────────────────────────────────────────────────────────────────

/**
 * A cross-platform date/time editor rendered inside a Modal.
 * Local state decouples user edits from the parent until 저장 is pressed.
 */
export function DateTimeModal({
  visible,
  initialValue,
  allDay = false,
  minimumDate,
  onCancel,
  onConfirm,
}: DateTimeModalProps) {
  const { t, i18n } = useTranslation();

  /**
   * Buffered edit state — starts equal to `initialValue` every time the
   * modal opens. Does NOT bubble up to the parent until 저장.
   */
  const [draft, setDraft] = useState<Date>(initialValue);

  /**
   * 열릴 때(또는 처음 값의 «때»가 바뀌었을 때)만 처음 값으로 맞춘다.
   * Date 객체로 견주면 부모가 다시 그릴 때마다 새 객체라, 고르던 날짜가 처음으로 되돌아간다.
   */
  const initialTime = initialValue.getTime();
  useEffect(() => {
    if (visible) setDraft(new Date(initialTime));
  }, [visible, initialTime]);

  /**
   * Merge the date portion of the selection with the current draft's time.
   * Called by the date-only picker.
   */
  const handleDateChange = (_e: DateTimePickerEvent, selected?: Date) => {
    if (!selected) return;
    setDraft((prev) => {
      const next = new Date(selected);
      // Preserve the existing hour/minute — we only replaced year/month/day.
      next.setHours(prev.getHours(), prev.getMinutes(), 0, 0);
      return next;
    });
  };

  /**
   * Merge the time portion of the selection with the current draft's date.
   * Called by the time-only picker.
   */
  const handleTimeChange = (_e: DateTimePickerEvent, selected?: Date) => {
    if (!selected) return;
    setDraft((prev) => {
      const next = new Date(prev);
      next.setHours(selected.getHours(), selected.getMinutes(), 0, 0);
      return next;
    });
  };

  /** Commit the buffered draft to the parent and close. */
  const handleConfirm = () => {
    // Clamp to minimumDate if the user selected an earlier value.
    if (minimumDate && draft < minimumDate) {
      onConfirm(minimumDate);
      return;
    }
    onConfirm(draft);
  };

  const pickerLocale = PICKER_LOCALE[i18n.language] ?? 'ko-KR';

  /** 고른 때 한 줄 — «2026년 12월 26일 (토) 19:00» */
  const preview = new Intl.DateTimeFormat(i18n.language, {
    year: 'numeric', month: 'long', day: 'numeric', weekday: 'short',
    ...(allDay ? {} : { hour: '2-digit', minute: '2-digit', hour12: false }),
  }).format(draft);

  return (
    <CrayonSheet visible={visible} onClose={onCancel} testID="date-modal">
      <Text style={styles.preview}>{preview}</Text>

      {/*
        날짜 — 년·월·일 휠. 🔴 display="inline"(달력)으로 되돌리지 말 것: 위의 «2026년 3월»을 누르면
        날짜 칸이 사라지고 년·월 휠만 남아 날을 고를 수 없는 것처럼 보인다(LEAD 12-31).
      */}
      <DateTimePicker
        value={draft}
        mode="date"
        display="spinner"
        onChange={handleDateChange}
        themeVariant="light"
        textColor={CRAYON.ink}
        locale={pickerLocale}
        // Only pass minimumDate when provided (exactOptionalPropertyTypes)
        {...(minimumDate ? { minimumDate } : {})}
        style={styles.date}
      />

      {/* 시각 — 작은 버튼을 누르면 휠(LEAD «시간 수정 부분도 좀더 작게») */}
      {!allDay && (
        <View style={styles.timeRow}>
          <Text style={styles.timeLabel}>{t('time.time')}</Text>
          <DateTimePicker
            value={draft}
            mode="time"
            display="compact"
            onChange={handleTimeChange}
            themeVariant="light"
            accentColor={CRAYON.coral}
            locale={pickerLocale}
          />
        </View>
      )}

      <CrayonButton label={t('common.save')} onPress={handleConfirm} testID="date-modal-save" />
      <Pressable onPress={onCancel} style={styles.cancel} accessibilityRole="button">
        <Text style={styles.cancelText}>{t('common.cancel')}</Text>
      </Pressable>
    </CrayonSheet>
  );
}

const styles = StyleSheet.create({
  preview: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 24, color: CRAYON.ink, textAlign: 'center' },
  date: { width: '100%' },
  timeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 44 },
  timeLabel: { fontSize: 16, color: CRAYON.ink },
  cancel: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  cancelText: { fontSize: 15, color: CRAYON.inkSub },
});
