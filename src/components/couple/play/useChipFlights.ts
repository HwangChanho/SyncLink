/**
 * useChipFlights — 표가 바뀌면 칩을 날리고, 날아가는 동안 보일 숫자를 맞춘다.
 * 떠난 칩은 출발할 때 빠지고, 닿은 칩은 도착할 때 더해진다. 날아가는 중에 또 바뀌면 앞의 것은 바로 끝난 것으로 친다.
 */
import { useEffect, useRef, useState } from 'react';
import * as Haptics from 'expo-haptics';
import { useReducedMotion } from 'react-native-reanimated';
import { chipMoves, potTotal, type ChipMove, type ChipSpot, type ChipTable } from '@/lib/chipTable';

/** 한 묶음이 나는 시간 · 다음 묶음까지 쉬는 시간(ms) */
export const FLIGHT_MS = 480;
const REST_MS = 120;

/** 화면에 보이는 칩 숫자 */
export interface ChipShown { stack: number[]; bet: number[]; pot: number }

const shownOf = (table: ChipTable): ChipShown => ({
  stack: table.players.map((p) => p.stack), bet: table.players.map((p) => p.bet), pot: potTotal(table),
});

/** 한 자리의 칩을 더하거나 뺀 새 값 */
function add(shown: ChipShown, spot: ChipSpot, seat: number, amount: number): ChipShown {
  if (spot === 'pot') return { ...shown, pot: shown.pot + amount };
  return { ...shown, [spot]: shown[spot].map((n, i) => (i === seat ? n + amount : n)) };
}

/**
 * @param table - 지금 표
 * @param quiet - true 면 날리지 않고 바로 바꾼다(되돌리기 · 이어하기)
 * @returns shown = 보일 숫자, flights = 지금 나는 칩들(key 가 바뀌면 새로 난다)
 */
export function useChipFlights(table: ChipTable, quiet: boolean): { shown: ChipShown; flights: { key: number; moves: ChipMove[] } | null } {
  const still = useReducedMotion();
  const [shown, setShown] = useState(() => shownOf(table));
  const [flights, setFlights] = useState<{ key: number; moves: ChipMove[] } | null>(null);
  const last = useRef(table);
  const key = useRef(0);

  useEffect(() => {
    const prev = last.current;
    last.current = table;
    if (prev === table) return undefined;
    const steps = quiet || still ? [] : chipMoves(prev, table);
    if (steps.length === 0) { setFlights(null); setShown(shownOf(table)); return undefined; }

    let now = shownOf(prev);
    const timers = steps.flatMap((moves, i) => {
      const start = i * (FLIGHT_MS + REST_MS);
      return [
        setTimeout(() => {
          now = moves.reduce((s, m) => add(s, m.from, m.seat, -m.amount), now);
          setShown(now);
          key.current += 1;
          setFlights({ key: key.current, moves });
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
        }, start),
        setTimeout(() => {
          now = moves.reduce((s, m) => add(s, m.to, m.seat, m.amount), now);
          setFlights(null);
          // 마지막에는 진짜 값으로 맞춘다
          setShown(i === steps.length - 1 ? shownOf(table) : now);
        }, start + FLIGHT_MS),
      ];
    });
    return () => timers.forEach(clearTimeout);
  }, [table, quiet, still]);

  return { shown, flights };
}
