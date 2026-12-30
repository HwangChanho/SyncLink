/**
 * ChipBoard — 위에서 내려다본 탁자. 자리를 타원 둘레에 놓고(첫 자리가 아래, 시계 방향) 칩을 그린다. 규칙은 모른다.
 */
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { Text } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { chipValues, toChips, turnOf, type ChipMove, type ChipSpot, type ChipTable } from '@/lib/chipTable';
import { Chip, ChipStack } from './Chip';
import { FLIGHT_MS, useChipFlights } from './useChipFlights';

/** 탁자 천 — 크레용 풀색(이 화면에서만 쓴다) */
const FELT = '#A9CBA0';
/** 자리 상자 크기 */
const SEAT = { w: 86, h: 54 } as const;
/** 자리 앞 칩과 숫자가 차지하는 크기 */
const BET = { w: 48, h: 50 } as const;
/** 나는 칩 크기 · 칩끼리 벌어지는 시간(ms) */
const FLY = 24;
const GAP_MS = 35;
/** 탁자가 이보다 낮으면(작은 휴대폰) 가운데 더미를 한 장으로 줄여 위아래 자리의 숫자를 가리지 않는다 */
const LOW_TABLE = 300;

interface Point { x: number; y: number }

/** 탁자 위 자리들의 좌표 */
function places(size: { w: number; h: number }, count: number) {
  const center = { x: size.w / 2, y: size.h / 2 };
  const rx = center.x - SEAT.w / 2 - 2, ry = center.y - SEAT.h / 2 - 2;
  const on = (i: number, kx: number, ky: number): Point => {
    const angle = Math.PI / 2 + (i * 2 * Math.PI) / count;
    return { x: center.x + rx * kx * Math.cos(angle), y: center.y + ry * ky * Math.sin(angle) };
  };
  // 좁거나 낮은 화면에서는 자리 상자와 낸 칩이 겹치지 않게 그 방향만 더 안으로 들인다
  const betX = Math.min(0.6, 1 - (SEAT.w / 2 + BET.w / 2) / rx);
  const betY = Math.min(0.6, 1 - (SEAT.h / 2 + BET.h / 2) / ry);
  return {
    center,
    seat: (i: number) => on(i, 1, 1),
    /** 자리 앞 — 자리와 가운데 사이 */
    bet: (i: number) => on(i, betX, betY),
  };
}

export interface ChipBoardProps {
  table: ChipTable;
  startStack: number;
  /** 칩을 날리지 않고 바로 보인다(되돌리기 · 이어하기) */
  quiet: boolean;
  /** 이긴 사람 고르기 — 누를 수 있는 자리들과 고른 자리들. null = 고르는 때가 아니다 */
  choose: { eligible: readonly number[]; picked: readonly number[]; onToggle: (seat: number) => void } | null;
  /** 칩이 없는 자리를 눌러 다시 채운다(판이 끝났을 때만) */
  onRefill: (seat: number) => void;
}

export function ChipBoard({ table, startStack, quiet, choose, onRefill }: ChipBoardProps) {
  const { t } = useTranslation();
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const { shown, flights } = useChipFlights(table, quiet);
  const values = chipValues(startStack);
  const turn = turnOf(table);
  const at = size && places(size, table.players.length);
  const spot = (kind: ChipSpot, seat: number): Point => (
    !at ? { x: 0, y: 0 } : kind === 'pot' ? at.center : kind === 'bet' ? at.bet(seat) : at.seat(seat)
  );
  /** 한 점을 가운데로 하는 자리 */
  const put = (p: Point, w: number, h: number) => ({ position: 'absolute' as const, left: p.x - w / 2, top: p.y - h / 2, width: w, height: h });

  return (
    <View style={styles.board} onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })} testID="chip-board">
      {at && size && (
        <>
          <View style={[styles.felt, { borderRadius: Math.min(size.w, size.h) / 2 }]} />
          <View style={[put(at.center, 130, 96), styles.pot]} pointerEvents="none">
            <ChipStack amount={shown.pot} values={values} size={26} max={size.h < LOW_TABLE ? 1 : 5} />
            {shown.pot > 0 && <Text style={styles.potText} testID="chip-pot">{shown.pot.toLocaleString()}</Text>}
          </View>
          {table.players.map((p, i) => {
            const eligible = choose?.eligible.includes(i) ?? false;
            const picked = choose?.picked.includes(i) ?? false;
            const refillable = table.phase === 'over' && p.stack === 0;
            const won = table.phase === 'over' ? table.won[i] ?? 0 : 0;
            const lit = turn === i || picked || won > 0;
            return (
              <Pressable
                key={i}
                style={[put(at.seat(i), SEAT.w, SEAT.h), (choose ? !eligible : p.folded && !refillable) && styles.out, table.dealer === i && styles.front]}
                disabled={!eligible && !refillable}
                onPress={() => (eligible ? choose?.onToggle(i) : onRefill(i))}
                accessibilityRole={choose ? 'checkbox' : 'button'}
                accessibilityState={{ checked: picked, disabled: !eligible && !refillable }}
                accessibilityLabel={`${p.name}, ${shown.stack[i] ?? 0}`}
                testID={`chip-seat-${i}`}
              >
                <CrayonBox seed={80 + i} radius={16} fill={lit ? CRAYON.highlight : CRAYON.card} stroke={turn === i || eligible ? CRAYON.coral : CRAYON.ink} style={styles.seat}>
                  <Text style={styles.name} numberOfLines={1}>{p.name}</Text>
                  <Text style={styles.stack} numberOfLines={1} testID={`chip-stack-${i}`}>
                    {refillable ? t('couple.pl_c_refill') : won > 0 && !flights ? `+${won.toLocaleString()}` : (shown.stack[i] ?? 0).toLocaleString()}
                  </Text>
                </CrayonBox>
                {table.dealer === i && <View style={styles.dealer}><Text style={styles.dealerText} allowFontScaling={false}>D</Text></View>}
              </Pressable>
            );
          })}
          {shown.bet.map((amount, i) => amount > 0 && (
            <View key={i} style={[put(at.bet(i), BET.w, BET.h), styles.bet]} pointerEvents="none">
              <ChipStack amount={amount} values={values} size={20} max={4} />
              <Text style={styles.betText} numberOfLines={1} testID={`chip-bet-${i}`}>{amount.toLocaleString()}</Text>
            </View>
          ))}
          {flights?.moves.map((m) => (
            <Flight key={`${flights.key}-${m.seat}`} move={m} from={spot(m.from, m.seat)} to={spot(m.to, m.seat)} values={values} />
          ))}
        </>
      )}
    </View>
  );
}

/** 한 자리에서 나가는(들어오는) 칩들 */
function Flight({ move, from, to, values }: { move: ChipMove; from: Point; to: Point; values: readonly number[] }) {
  return (
    <>
      {toChips(move.amount, values, 5).map((kind, i) => <FlyingChip key={i} kind={kind} from={from} to={to} order={i} />)}
    </>
  );
}

/** 던져진 칩 하나 — 살짝 떠올라 돌면서 간다. 크기 변화 없이 transform 만 움직인다 */
function FlyingChip({ kind, from, to, order }: { kind: number; from: Point; to: Point; order: number }) {
  const p = useSharedValue(0);
  useEffect(() => {
    p.value = withDelay(order * GAP_MS, withTiming(1, { duration: FLIGHT_MS - 5 * GAP_MS, easing: Easing.out(Easing.cubic) }));
  }, [p, order]);
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateX: from.x + (to.x - from.x) * p.value - FLY / 2 },
      { translateY: from.y + (to.y - from.y) * p.value - FLY / 2 - 34 * Math.sin(Math.PI * p.value) - order * 4 * p.value },
      { rotate: `${p.value * 360}deg` },
    ],
  }));
  return <Animated.View style={[styles.fly, style]} pointerEvents="none"><Chip kind={kind} label="" size={FLY} /></Animated.View>;
}

const styles = StyleSheet.create({
  board: { flex: 1, width: '100%', maxWidth: 860, maxHeight: 760, alignSelf: 'center' },
  // 자리 상자들이 천의 가장자리에 걸치게 안쪽으로 들인다
  felt: { position: 'absolute', left: SEAT.w / 2 - 14, right: SEAT.w / 2 - 14, top: SEAT.h / 2, bottom: SEAT.h / 2, backgroundColor: FELT, borderWidth: 3, borderColor: CRAYON.ink },
  pot: { alignItems: 'center', justifyContent: 'center', gap: 2 },
  potText: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 28, color: CRAYON.ink },
  seat: { width: SEAT.w, height: SEAT.h, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  out: { opacity: 0.45 },
  // 딜러 표시가 옆자리 밑으로 들어가지 않게
  front: { zIndex: 1 },
  name: { fontSize: 13, color: CRAYON.ink, maxWidth: '100%' },
  stack: { fontSize: 16, fontWeight: '800', color: CRAYON.ink },
  dealer: { position: 'absolute', right: -11, top: -12, width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, borderColor: CRAYON.ink, backgroundColor: CRAYON.card, alignItems: 'center', justifyContent: 'center' },
  dealerText: { fontSize: 12, fontWeight: '800', color: CRAYON.ink },
  bet: { alignItems: 'center', justifyContent: 'center' },
  betText: { fontSize: 13, fontWeight: '800', color: CRAYON.ink },
  fly: { position: 'absolute', left: 0, top: 0 },
});
