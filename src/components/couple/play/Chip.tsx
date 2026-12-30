/** Chip — 칩 한 개와 칩 더미. 색 네 가지는 작은 값부터 종이색 · 코랄 · 하늘 · 잉크 */
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { Text } from '@/components/common/AppText';
import { CRAYON } from '@/constants/coupleTheme';
import { toChips } from '@/lib/chipTable';

const FACE = [CRAYON.card, CRAYON.coral, CRAYON.sky, CRAYON.ink] as const;
/** 테두리의 여섯 줄무늬(40 격자, 반지름 16) */
const STRIPES = Array.from({ length: 6 }, (_, i) => {
  const at = (deg: number, r: number) => `${20 + r * Math.cos((deg * Math.PI) / 180)} ${20 + r * Math.sin((deg * Math.PI) / 180)}`;
  return `M${at(i * 60, 13)} L${at(i * 60, 18)}`;
}).join(' ');

export interface ChipProps {
  /** 0 = 가장 작은 칩 … 3 */
  kind: number;
  /** 가운데 숫자. 빈 글자면 무늬만 */
  label: string;
  size: number;
}

export const Chip = memo(function Chip({ kind, label, size }: ChipProps) {
  const face = FACE[kind] ?? CRAYON.card;
  const dark = kind === 3;
  return (
    <View style={{ width: size, height: size }}>
      <Svg width={size} height={size} viewBox="0 0 40 40">
        <Circle cx={20} cy={20} r={18} fill={face} stroke={CRAYON.ink} strokeWidth={2} />
        <Path d={STRIPES} stroke={dark ? CRAYON.butter : kind === 0 ? CRAYON.coral : CRAYON.card} strokeWidth={6} />
        <Circle cx={20} cy={20} r={12} fill={face} stroke={dark ? CRAYON.butter : CRAYON.ink} strokeWidth={1.2} />
      </Svg>
      {label !== '' && (
        <View style={styles.center}>
          <Text allowFontScaling={false} style={[styles.label, { fontSize: size * (label.length > 3 ? 0.22 : 0.27), color: dark ? CRAYON.card : CRAYON.ink }]}>{label}</Text>
        </View>
      )}
    </View>
  );
});

/** 칩에 적는 짧은 숫자 — 1000 → 1K */
export const chipLabel = (value: number): string => (value >= 1000 ? `${value / 1000}K` : String(value));

/** 금액만큼 쌓인 더미 — 칩마다 조금씩 위로 겹친다. 0 이면 아무것도 안 그린다 */
export function ChipStack({ amount, values, size = 22, max = 6 }: { amount: number; values: readonly number[]; size?: number; max?: number }) {
  const chips = toChips(amount, values, max);
  if (chips.length === 0) return null;
  const lift = size * 0.2;
  return (
    <View style={{ width: size, height: size + lift * (chips.length - 1) }}>
      {chips.map((kind, i) => (
        <View key={i} style={{ position: 'absolute', bottom: i * lift }}><Chip kind={kind} label="" size={size} /></View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  label: { fontWeight: '800' },
});
