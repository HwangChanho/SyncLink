/**
 * DaysRow — 일정 화면의 «며칠 동안 − 3일 +». 끝나는 날을 달력에서 찾지 않고 날수로 늘린다(12-30 LEAD «연속 일정도 등록»).
 */
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonRow } from '@/components/couple/CrayonRow';
import { CRAYON } from '@/constants/coupleTheme';

export interface DaysRowProps {
  /** 지금 날수(1 = 하루) */
  days: number;
  max: number;
  onChange: (days: number) => void;
}

export function DaysRow({ days, max, onChange }: DaysRowProps) {
  const { t } = useTranslation();
  /** − / + 한 개 */
  const step = (delta: -1 | 1, off: boolean) => (
    <Pressable
      onPress={() => onChange(days + delta)}
      disabled={off}
      style={({ pressed }) => [styles.button, off && styles.off, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={t(delta < 0 ? 'event.form.days_less' : 'event.form.days_more')}
      testID={delta < 0 ? 'event-days-less' : 'event-days-more'}
    >
      <Ionicons name={delta < 0 ? 'remove' : 'add'} size={20} color={CRAYON.ink} />
    </Pressable>
  );
  return (
    <CrayonRow
      label={t('event.form.days')}
      right={(
        <View style={styles.stepper}>
          {step(-1, days <= 1)}
          <Text style={styles.value} accessibilityLiveRegion="polite" testID="event-days">{t('event.form.days_n', { n: days })}</Text>
          {step(1, days >= max)}
        </View>
      )}
      last
    />
  );
}

const styles = StyleSheet.create({
  stepper: { flexDirection: 'row', alignItems: 'center' },
  button: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  off: { opacity: 0.3 },
  pressed: { opacity: 0.5 },
  value: { minWidth: 44, textAlign: 'center', fontSize: 16, color: CRAYON.ink, fontVariant: ['tabular-nums'] },
});
