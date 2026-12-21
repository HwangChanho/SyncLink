/**
 * CrayonChip — 고르는 알약 하나(반복·알림·끝나는 때). 켜지면 버터색.
 * 하나만 고르는 묶음이면 role="radio"(기본), 여러 개 고르면 role="checkbox".
 */
import { Pressable, StyleSheet } from 'react-native';
import { Text } from '@/components/common/AppText';
import { CRAYON } from '@/constants/coupleTheme';
import { CrayonBox } from './CrayonBox';

export interface CrayonChipProps {
  label: string;
  on: boolean;
  onPress: () => void;
  role?: 'radio' | 'checkbox';
  /** 동그라미(요일)로 그린다 — 첫 글자만 보이고, 화면 읽기는 이름 전체를 읽는다(영어 Mon → M) */
  round?: boolean;
  testID?: string | undefined;
}

export function CrayonChip({ label, on, onPress, role = 'radio', round = false, testID }: CrayonChipProps) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={round ? 4 : 0}
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={role === 'radio' ? { selected: on } : { checked: on }}
      testID={testID}
    >
      <CrayonBox
        seed={label.length * 7 + 101}
        radius={round ? 18 : 20}
        strokeWidth={1.8}
        roughness={0.6}
        fill={on ? CRAYON.butter : CRAYON.card}
        style={round ? styles.round : styles.chip}
      >
        <Text style={styles.text}>{round ? label.charAt(0) : label}</Text>
      </CrayonBox>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  chip: { minHeight: 44, paddingHorizontal: 12, alignItems: 'center', justifyContent: 'center' },
  // 요일 7개가 한 줄에 선이 맞닿지 않게 들어가는 크기. 누르는 면은 hitSlop 으로 44
  round: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  text: { fontSize: 14, color: CRAYON.ink },
});
