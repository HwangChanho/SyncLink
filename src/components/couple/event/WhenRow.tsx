/**
 * WhenRow — 일정 화면의 «시작»·«끝» 한 줄. 누르면 날짜(와 시각)를 고른다.
 *   - 앱: 날짜 고르기 창(DateTimeModal)
 *   - 웹: 줄 위에 투명한 날짜 입력칸을 겹쳐 브라우저 달력이 바로 뜬다(StartedOnPicker 와 같은 방법)
 */
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { DateTimeModal } from '@/components/common/DateTimeModal';
import { CrayonRow } from '@/components/couple/CrayonRow';
import { formatLocalDate, parseLocalDate } from '@/lib/coupleDays';
import { formatEventWhen } from '@/lib/eventWhen';

export interface WhenRowProps {
  label: string;
  value: Date;
  /** 하루 종일이면 날짜만 */
  allDay: boolean;
  /** 이보다 앞은 못 고른다(끝 줄에서 시작을 준다) */
  min?: Date | undefined;
  onPick: (value: Date) => void;
  last?: boolean | undefined;
  testID?: string | undefined;
}

/** Date → 웹 입력칸 값('YYYY-MM-DDTHH:mm' 또는 'YYYY-MM-DD', 기기 시간대) */
function toInputValue(d: Date, allDay: boolean): string {
  if (allDay) return formatLocalDate(d);
  const hh = String(d.getHours()).padStart(2, '0');
  const mm = String(d.getMinutes()).padStart(2, '0');
  return `${formatLocalDate(d)}T${hh}:${mm}`;
}

export function WhenRow({ label, value, allDay, min, onPick, last, testID }: WhenRowProps) {
  const { i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const row = { label, value: formatEventWhen(value, null, allDay, i18n.language), last };

  if (Platform.OS === 'web') {
    return (
      <View>
        <CrayonRow {...row} />
        <input
          type={allDay ? 'date' : 'datetime-local'}
          aria-label={label}
          value={toInputValue(value, allDay)}
          min={min ? toInputValue(min, allDay) : undefined}
          onClick={(e) => (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.()}
          onChange={(e) => {
            const v = (e.target as HTMLInputElement).value;
            // 'YYYY-MM-DDTHH:mm' 은 브라우저가 기기 시간대로 읽는다. 날짜만이면 UTC 로 읽혀 직접 나눈다
            const picked = allDay ? parseLocalDate(v) : new Date(v);
            if (picked && !Number.isNaN(picked.getTime())) onPick(picked);
          }}
          style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer', width: '100%', height: '100%' }}
          data-testid={testID}
        />
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <CrayonRow {...row} onPress={() => setOpen(true)} testID={testID} />
      <DateTimeModal
        visible={open}
        initialValue={value}
        allDay={allDay}
        {...(min ? { minimumDate: min } : {})}
        onCancel={() => setOpen(false)}
        onConfirm={(d) => { setOpen(false); onPick(d); }}
      />
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { width: '100%' } });
