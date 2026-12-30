/**
 * StartedOnPicker — «사귄 날 정하기» 버튼 하나(2.0 둘의 홈 · 마이에서도 쓸 것).
 *
 *   - 앱: 누르면 날짜 모달(DateTimeModal, 날짜만)
 *   - 웹: 버튼 위에 투명한 <input type="date"> 를 겹쳐, 누르면 브라우저 달력이 바로 뜬다(showPicker)
 * 미래 날짜는 받지 않는다(오늘로 맞춘다 — 시작 화면과 같은 규칙). 직접 넣는 기념일과 상대 생일(올해 날짜로 고르기도 한다)은 allowFuture 로 받는다.
 *
 * children 을 주면 «사귄 날 정하기» 버튼 대신 그것을 누름 부분으로 쓴다(마이의 «사귄 날» 줄).
 */
import { useState, type ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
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
  /**
   * 보이는 누름 부분(없으면 «사귄 날 정하기» 버튼). 줄 모양 등 다른 겉모습을 쓸 때 준다.
   * 웹: 이 위에 투명 날짜 입력칸이 겹친다 · 앱: 누르면 날짜 모달.
   */
  children?: ReactNode | undefined;
  /** 미래 날짜도 받는다(직접 넣는 기념일 · 상대 생일) */
  allowFuture?: boolean | undefined;
  /** children 을 쓸 때 앱 누름 부분의 testID */
  testID?: string | undefined;
  /** 화면 읽기용 이름(웹 날짜 칸) — 없으면 «사귄 날 고르기» */
  label?: string | undefined;
}

export function StartedOnPicker({ value, saving, onPick, children, allowFuture = false, testID, label }: StartedOnPickerProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const today = new Date();
  const todayKey = formatLocalDate(today);

  if (Platform.OS === 'web') {
    return (
      <View style={children ? styles.wrapFull : styles.wrap}>
        {children ?? <CrayonButton label={t('couple.h_set_date')} variant="secondary" onPress={() => undefined} loading={saving} testID="couple-home-set-date" />}
        {!saving && (
          <input
            type="date"
            aria-label={label ?? t('couple.date_pick')}
            max={allowFuture ? undefined : todayKey}
            value={value ?? ''}
            // 입력칸 글자 부분을 눌러도 달력이 뜨게(크롬은 아이콘을 눌러야만 뜬다)
            onClick={(e) => (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.()}
            onChange={(e) => {
              const v = (e.target as HTMLInputElement).value;
              if (v) onPick(!allowFuture && v > todayKey ? todayKey : v);
            }}
            style={{ position: 'absolute', inset: 0, opacity: 0, cursor: 'pointer', width: '100%', height: '100%' }}
            data-testid="couple-home-date-input"
          />
        )}
      </View>
    );
  }

  return (
    <View style={children ? styles.wrapFull : styles.wrap}>
      {children
        ? <Pressable onPress={() => setOpen(true)} disabled={saving} accessibilityRole="button" testID={testID}>{children}</Pressable>
        : <CrayonButton label={t('couple.h_set_date')} variant="secondary" onPress={() => setOpen(true)} loading={saving} testID="couple-home-set-date" />}
      <DateTimeModal
        visible={open}
        initialValue={(value ? parseLocalDate(value) : null) ?? today}
        allDay
        onCancel={() => setOpen(false)}
        onConfirm={(d) => {
          setOpen(false);
          onPick(formatLocalDate(!allowFuture && d > today ? today : d));
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '75%', alignSelf: 'center' },
  /** children(줄 모양)을 쓸 때 — 부모 폭 그대로 */
  wrapFull: { width: '100%' },
});
