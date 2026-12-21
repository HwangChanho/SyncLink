/**
 * CrayonPerk — «그림 칸 + 두세 단어» 하나(LEAD 12-20 «글은 적게 그림은 많게»). 결제 화면과 연결 끊기 화면이 같이 쓴다.
 * 여러 개를 CrayonPerks 로 감싸면 한 줄에 고르게 놓인다.
 */
import { type ComponentProps, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '@/components/common/AppText';
import { CRAYON } from '@/constants/coupleTheme';
import { CrayonBox } from './CrayonBox';

/** 동그라미 바탕 — 시안의 옅은 세 색 */
export const PERK_FILL = { pink: '#FBE3DE', sky: '#DCEAF5', butter: '#FFF4D2' } as const;
const PERK_SIZE = 64;

export interface CrayonPerkProps {
  /** 두세 단어(줄바꿈 포함) */
  label: string;
  fill: string;
  /** 외곽선 모양 씨앗 */
  seed: number;
  icon?: ComponentProps<typeof Ionicons>['name'];
  /** icon 대신 직접 그린 그림 */
  children?: ReactNode;
}

/** 그림 하나 — 크레용 동그라미 + 두세 단어 */
export function CrayonPerk({ label, fill, seed, icon, children }: CrayonPerkProps) {
  return (
    <View style={styles.perk}>
      <CrayonBox seed={seed} fill={fill} radius={PERK_SIZE / 2} style={styles.circle}>
        {icon ? <Ionicons name={icon} size={26} color={CRAYON.ink} /> : children}
      </CrayonBox>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

/** 그림들을 한 줄에 고르게 */
export function CrayonPerks({ children }: { children: ReactNode }) {
  return <View style={styles.row}>{children}</View>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
  perk: { flex: 1, alignItems: 'center', gap: 8 },
  circle: { width: PERK_SIZE, height: PERK_SIZE, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 13, lineHeight: 18, color: CRAYON.ink, textAlign: 'center' },
});
