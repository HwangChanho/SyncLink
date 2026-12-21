/**
 * CrayonRow — 크레용 카드 안 한 줄: 이름(·작은 글) … 값·오른쪽 부품 ›
 * 마이 화면과 설정 화면들이 같이 쓴다(12-21 CoupleMy 에서 꺼냄).
 */
import { type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from '@/components/common/AppText';
import { CRAYON } from '@/constants/coupleTheme';

export interface CrayonRowProps {
  label: string;
  /** 이름 앞 작은 그림(선택) */
  icon?: ReactNode;
  /** 이름 아래 작은 글(선택) */
  sub?: string | undefined;
  /** 오른쪽 값(선택) */
  value?: string | undefined;
  /** 오른쪽 부품(스위치·고른 표시·도는 표시). 주면 › 를 그리지 않는다. null = 오른쪽을 비움 */
  right?: ReactNode;
  /** 위험한 줄(탈퇴·끄기) — 이름을 빨갛게 */
  danger?: boolean | undefined;
  /** 여러 개 중 하나 고르기일 때 고른 줄인지(화면 읽기용) */
  selected?: boolean | undefined;
  disabled?: boolean | undefined;
  /** 누름 — 없으면 겉모습만(부모가 누름을 맡을 때 · 오른쪽 스위치가 누름을 맡을 때) */
  onPress?: (() => void) | undefined;
  /** 카드 마지막 줄이면 아래 점선을 안 긋는다 */
  last?: boolean | undefined;
  testID?: string | undefined;
}

export function CrayonRow({
  label, icon, sub, value, right, danger, selected, disabled, onPress, last, testID,
}: CrayonRowProps) {
  const body = (
    <View style={[styles.row, !last && styles.divider]}>
      {icon}
      <View style={styles.text}>
        <Text style={[styles.label, danger && styles.danger]}>{label}</Text>
        {sub && <Text style={styles.sub}>{sub}</Text>}
      </View>
      {value && <Text style={styles.value}>{value}</Text>}
      {right === undefined ? <Text style={styles.chevron}>›</Text> : right}
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected, disabled: !!disabled }}
      testID={testID}
    >
      {({ pressed }) => <View style={pressed && styles.pressed}>{body}</View>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // 최소 높이 52 — 손가락 닿는 면 44 이상
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingVertical: 10, gap: 8 },
  divider: { borderBottomWidth: 1, borderStyle: 'dashed', borderBottomColor: CRAYON.divider },
  text: { flex: 1, gap: 2 },
  label: { fontSize: 16, color: CRAYON.ink },
  danger: { color: CRAYON.danger },
  sub: { fontSize: 12, color: CRAYON.inkSub },
  value: { fontSize: 14, color: CRAYON.inkSub },
  chevron: { fontSize: 18, color: CRAYON.inkSub },
  pressed: { opacity: 0.6 },
});
