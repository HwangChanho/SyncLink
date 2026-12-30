/**
 * ColorPicker — 일정 색 고르기 한 줄(12-30 LEAD «일정 색별로 구분»).
 * 맨 앞 = 넣은 사람 색(기본) · 나머지 = eventColor 의 크레용 색. 고른 색에는 체크.
 */
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { CRAYON } from '@/constants/coupleTheme';
import { EVENT_COLORS, eventTint } from '@/lib/eventColor';

export interface ColorPickerProps {
  /** 고른 색. null = 넣은 사람 색 */
  value: string | null;
  /** 내가 넣은 일정인가(맨 앞 칸의 색) */
  mine: boolean;
  onPick: (color: string | null) => void;
}

export function ColorPicker({ value, mine, onPick }: ColorPickerProps) {
  const { t } = useTranslation();
  const choices = [{ value: null, name: 'default' }, ...EVENT_COLORS] as const;
  return (
    <View style={styles.row} accessibilityRole="radiogroup" accessibilityLabel={t('event.form.color')} testID="event-colors">
      {choices.map((c) => {
        const on = c.value === value;
        return (
          <Pressable
            key={c.name}
            onPress={() => onPick(c.value)}
            style={({ pressed }) => [styles.cell, pressed && styles.pressed]}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={t(`event.form.color_${c.name}`)}
            testID={`event-color-${c.name}`}
          >
            <View style={[styles.swatch, { backgroundColor: eventTint(c.value, mine) }, on && styles.on]}>
              {on && <Ionicons name="checkmark" size={18} color={CRAYON.ink} />}
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row' },
  cell: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  swatch: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  on: { borderWidth: 2, borderColor: CRAYON.ink },
});
