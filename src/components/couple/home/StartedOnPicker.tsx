/**
 * StartedOnPicker — «사귄 날 정하기» 버튼 하나(2.0 둘의 홈 · 마이에서도 쓸 것).
 *
 *   - 앱: 누르면 날짜 모달(DateTimeModal, 날짜만)
 *   - 웹: 버튼 위에 투명한 <input type="date"> 를 겹쳐, 누르면 브라우저 달력이 바로 뜬다(showPicker)
 * 미래 날짜는 받지 않는다(오늘로 맞춘다 — 시작 화면과 같은 규칙).
 */
import { useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { DateTimeModal } from '@/components/common/DateTimeModal';
import { formatLocalDate, parseLocalDate } from '@/lib/coupleDays';

export interface StartedOnPickerProps {
  /** 지금 값('YYYY-MM-DD') — 모달이 이 날로 열린다 */
  value: string | null;
  /** 저장 중(버튼이 도는 표시) */
  saving: boolean;
  /** 고른 날 'YYYY-MM-DD' */
  onPick: (value: string) => void;
}

export function StartedOnPicker({ value, saving, onPick }: StartedOnPickerProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const today = new Date();
  const todayKey = formatLocalDate(today);

  if (Platform.OS === 'web') {
    return (
      <View style={styles.wrap}>
        <CrayonButton label={t('couple.h_set_date')} variant="secondary" onPress={() => undefined} loading={saving} testID="couple-home-set-date" />
        {!saving && (
          <input
            type="date"
            aria-label={t('couple.date_pick')}
            max={todayKey}
            value={value ?? ''}
            // 입력칸 글자 부분을 눌러도 달력이 뜨게(크롬은 아이콘을 눌러야만 뜬다)
            onClick={(e) => (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.()}
            onChange={(e) => {
              const v = (e.target as HTMLInputElement).value;
              if (v) onPick(v > todayKey ? todayKey : v);
            }}
            style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer', width: '100%', height: '100%' }}
            data-testid="couple-home-date-input"
          />
        )}
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      <CrayonButton label={t('couple.h_set_date')} variant="secondary" onPress={() => setOpen(true)} loading={saving} testID="couple-home-set-date" />
      <DateTimeModal
        visible={open}
        initialValue={(value ? parseLocalDate(value) : null) ?? today}
        allDay
        onCancel={() => setOpen(false)}
        onConfirm={(d) => {
          setOpen(false);
          onPick(formatLocalDate(d > today ? today : d));
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '75%', alignSelf: 'center' },
});
