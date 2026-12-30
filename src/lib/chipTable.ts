/**
 * chipTable — 칩 없이 만나서 포커 칠 때 쓰는 «칩 테이블»의 셈(12-30 LEAD). 화면을 모르는 순수 계산만 둔다.
 *
 * 카드는 진짜 카드로 치고, 앱은 칩만 센다: 블라인드 → 차례대로 베팅 → 팟 모으기 → 이긴 사람 고르기.
 * 진짜 돈과는 아무 상관이 없다. 규칙은 노리밋 홀덤의 베팅 순서를 따른다.
 *   - 둘이서 치면 딜러가 스몰 블라인드이고 첫 베팅을 먼저 한다
 *   - 올인으로 낸 칩이 서로 다르면 사이드 팟으로 나눈다
 *   - 단순하게 한 것: 최소 레이즈에 못 미치는 올인 뒤에도 모두 다시 레이즈할 수 있다
 */

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 8;

export interface ChipPlayer {
  name: string;
  /** 앞에 남은 칩 */
  stack: number;
  /** 이번 베팅 돌이에 낸 칩(아직 팟으로 안 모음) */
  bet: number;
  /** 이번 판에 낸 칩 모두 */
  total: number;
  /** 접었거나 이번 판에 안 들어왔다 */
  folded: boolean;
}

/** bet = 베팅 중 · show = 카드를 펴고 이긴 사람을 고를 때 · over = 판이 끝남 */
export type ChipPhase = 'bet' | 'show' | 'over';

export interface ChipTable {
  players: ChipPlayer[];
  /** 몇 번째 판(1부터) */
  hand: number;
  dealer: number;
  smallBlind: number;
  bigBlind: number;
  phase: ChipPhase;
  /** 0 프리플랍 · 1 플랍 · 2 턴 · 3 리버 */
  street: number;
  /** 맞춰야 할 금액 */
  currentBet: number;
  /** 다음 레이즈가 더해야 하는 최소 금액 */
  minRaise: number;
  /** 아직 행동해야 하는 자리들 — 맨 앞이 지금 차례 */
  pending: number[];
  /** 끝난 판에서 누가 얼마를 가져갔나(over 일 때만 뜻이 있다) */
  won: number[];
}

/** 팟 하나 — 나눠 가질 수 있는 자리들 */
export interface ChipPot {
  amount: number;
  eligible: number[];
}

/** 칩 네 가지의 값 — 시작 칩의 1/200 을 가장 작은 칩으로 */
export const chipValues = (startStack: number): readonly number[] => [1, 5, 20, 100].map((n) => (n * startStack) / 200);

/** 고를 수 있는 빅 블라인드(0 = 블라인드 없음) */
export const blindChoices = (startStack: number): readonly number[] => [0, 2, 4, 10].map((n) => (n * startStack) / 200);

const canAct = (p: ChipPlayer) => !p.folded && p.stack > 0;

/** from 다음 자리부터 한 바퀴 도는 순서(from 이 맨 끝) */
function around(count: number, from: number): number[] {
  return Array.from({ length: count }, (_, i) => (from + 1 + i) % count);
}

/** 칩을 앞으로 낸다. 모자라면 있는 만큼(올인) */
function put(p: ChipPlayer, amount: number): ChipPlayer {
  const paid = Math.min(p.stack, amount);
  return { ...p, stack: p.stack - paid, bet: p.bet + paid, total: p.total + paid };
}

/**
 * 새 게임 — 첫 판을 바로 시작한다.
 * @param names      - 자리 순서대로 이름(2~8)
 * @param startStack - 한 사람의 시작 칩
 * @param bigBlind   - 0 이면 블라인드 없이
 */
export function newChipTable(names: readonly string[], startStack: number, bigBlind: number): ChipTable {
  const players = names.map((name) => ({ name, stack: startStack, bet: 0, total: 0, folded: false }));
  return deal({
    players, hand: 0, dealer: names.length - 1, smallBlind: bigBlind / 2, bigBlind,
    phase: 'over', street: 0, currentBet: 0, minRaise: 0, pending: [], won: names.map(() => 0),
  });
}

/** 칩이 남은 사람 수 — 1 이면 더 칠 수 없다(다시 채우거나 끝낸다) */
export const playersWithChips = (table: ChipTable): number => table.players.filter((p) => p.stack > 0).length;

/** 다음 판 — 딜러를 옮기고 블라인드를 낸다. 칩 있는 사람이 둘 미만이면 그대로 돌려준다 */
export function deal(table: ChipTable): ChipTable {
  if (table.phase !== 'over' || playersWithChips(table) < MIN_PLAYERS) return table;
  const players = table.players.map((p) => ({ ...p, bet: 0, total: 0, folded: p.stack === 0 }));
  const seated = (from: number) => around(players.length, from).filter((i) => !players[i]?.folded);
  const dealer = seated(table.dealer)[0] ?? 0;
  const order = seated(dealer);           // 딜러 다음 자리부터, 딜러가 맨 끝
  const small = order.length === 2 ? dealer : order[0];
  const big = order.length === 2 ? order[0] : order[1];
  const post = (i: number | undefined, amount: number) => {
    const p = i === undefined ? undefined : players[i];
    if (i !== undefined && p) players[i] = put(p, amount);
  };
  let pending = order;
  if (table.bigBlind > 0) {
    post(small, table.smallBlind);
    post(big, table.bigBlind);
    pending = seated(big ?? dealer);       // 빅 블라인드 다음부터, 빅 블라인드가 마지막에 한 번 더
  }
  return settle({
    ...table, players, dealer, hand: table.hand + 1, phase: 'bet', street: 0,
    currentBet: table.bigBlind, minRaise: minRaiseOf(table), pending, won: players.map(() => 0),
  });
}

/** 새 베팅 돌이의 최소 베팅 — 블라인드가 없으면 1 */
const minRaiseOf = (table: Pick<ChipTable, 'bigBlind'>) => Math.max(1, table.bigBlind);

/** 지금 차례(베팅 중이 아니면 null) */
export const turnOf = (table: ChipTable): number | null => (table.phase === 'bet' ? table.pending[0] ?? null : null);

/** 지금 차례가 콜하려면 내야 하는 칩(가진 것보다 많으면 가진 만큼) */
export function toCall(table: ChipTable): number {
  const p = table.players[turnOf(table) ?? -1];
  return p ? Math.min(p.stack, Math.max(0, table.currentBet - p.bet)) : 0;
}

/** 할 수 있는 행동. raise 의 to = 이번 돌이에 낸 칩이 모두 얼마가 되게 할까 */
export type ChipAction = { kind: 'fold' } | { kind: 'call' } | { kind: 'raise'; to: number };

/** 이 금액으로 레이즈할 수 있나 — 최소 레이즈를 채우거나, 가진 칩을 모두 걸면서 지금 베팅보다 많아야 한다 */
export function canRaiseTo(table: ChipTable, to: number): boolean {
  const p = table.players[turnOf(table) ?? -1];
  if (!p || to > p.bet + p.stack || to <= table.currentBet) return false;
  return to >= table.currentBet + table.minRaise || to === p.bet + p.stack;
}

/** 지금 차례의 행동을 적용한다. 할 수 없는 행동이면 표를 그대로 돌려준다 */
export function act(table: ChipTable, action: ChipAction): ChipTable {
  const seat = turnOf(table);
  const p = seat === null ? undefined : table.players[seat];
  if (seat === null || !p) return table;
  const players = [...table.players];
  let { currentBet, minRaise } = table;
  let pending = table.pending.slice(1);
  if (action.kind === 'fold') {
    players[seat] = { ...p, folded: true };
  } else if (action.kind === 'call') {
    players[seat] = put(p, toCall(table));
  } else {
    if (!canRaiseTo(table, action.to)) return table;
    players[seat] = put(p, action.to - p.bet);
    minRaise = Math.max(minRaise, action.to - currentBet);
    currentBet = action.to;
    pending = around(players.length, seat).slice(0, -1);   // 레이즈했으니 나머지 모두 다시
  }
  return settle({ ...table, players, currentBet, minRaise, pending });
}

/** 행동 뒤 정리 — 차례를 넘기고, 돌이가 끝났으면 팟으로 모으고, 한 명만 남았으면 판을 끝낸다 */
function settle(table: ChipTable): ChipTable {
  const live = table.players.flatMap((p, i) => (p.folded ? [] : [i]));
  if (live.length === 1) return award(table, [[live[0] ?? 0]]);

  const pending = table.pending.filter((i) => {
    const p = table.players[i];
    return p !== undefined && canAct(p);
  });
  const active = table.players.filter(canAct).length;
  const next = table.players[pending[0] ?? -1];
  // 나머지가 모두 올인이고 맞출 것도 없으면 더 물어볼 것이 없다
  // (빅 블라인드가 모자라게 올인했을 수 있어 currentBet 이 아니라 실제로 낸 칩과 견준다)
  const done = !next || (active === 1 && next.bet >= Math.max(...table.players.map((p) => p.bet)));
  if (!done) return { ...table, pending };

  const players = table.players.map((p) => ({ ...p, bet: 0 }));
  const collected = { ...table, players, currentBet: 0, minRaise: minRaiseOf(table), pending: [] };
  if (active <= 1 || table.street === 3) {
    const show: ChipTable = { ...collected, phase: 'show', players: returnUncalled(players) };
    // 아무도 칩을 걸지 않은 판은 고를 것이 없으니 바로 끝낸다
    return chipPots(show).length > 0 ? show : award(show, []);
  }
  return { ...collected, street: table.street + 1, pending: around(players.length, table.dealer).filter((i) => canAct(players[i] as ChipPlayer)) };
}

/** 아무도 못 맞춘 칩(가장 많이 낸 사람이 두 번째보다 더 낸 만큼)을 카드를 펴기 전에 돌려준다 */
function returnUncalled(players: ChipPlayer[]): ChipPlayer[] {
  const [first = 0, second = 0] = players.map((p) => p.total).sort((a, b) => b - a);
  return players.map((p) => (p.total > second ? { ...p, stack: p.stack + first - second, total: second } : p));
}

/**
 * 팟들 — 앞이 본 팟, 뒤가 사이드 팟. 혼자만 가질 수 있는 몫(접은 사람과만 겨룬 칩)도 팟 하나로 나온다.
 */
export function chipPots(table: ChipTable): ChipPot[] {
  const live = table.players.flatMap((p, i) => (p.folded ? [] : [i]));
  const levels = [...new Set(live.map((i) => table.players[i]?.total ?? 0))].filter((n) => n > 0).sort((a, b) => a - b);
  const top = levels[levels.length - 1] ?? 0;
  let floor = 0;
  const pots: ChipPot[] = [];
  for (const level of levels) {
    // 접은 사람이 가장 높은 몫보다 더 낸 칩은 마지막 팟에 넣는다
    const cap = level === top ? Infinity : level;
    const amount = table.players.reduce((sum, p) => sum + Math.max(0, Math.min(p.total, cap) - floor), 0);
    pots.push({ amount, eligible: live.filter((i) => (table.players[i]?.total ?? 0) >= level) });
    floor = level;
  }
  return pots;
}

/** 가운데에 모인 칩(이번 돌이에 앞에 낸 칩은 빼고) */
export const potTotal = (table: ChipTable): number => (
  table.phase === 'over' ? 0 : table.players.reduce((sum, p) => sum + p.total - p.bet, 0)
);

/**
 * 팟을 나눠 주고 판을 끝낸다.
 * @param winners - 팟 순서대로 이긴 자리들(비기면 여럿). 혼자만 가질 수 있는 팟은 비워 둬도 그 사람이 가져간다
 */
export function award(table: ChipTable, winners: readonly (readonly number[])[]): ChipTable {
  const won = table.players.map(() => 0);
  const order = around(table.players.length, table.dealer);
  chipPots(table).forEach((pot, i) => {
    const picked = pot.eligible.length === 1 ? pot.eligible : pot.eligible.filter((s) => winners[i]?.includes(s));
    const seats = order.filter((s) => picked.includes(s));
    const share = Math.floor(pot.amount / Math.max(1, seats.length));
    // 나누어떨어지지 않는 칩은 딜러 다음 자리가 가져간다
    seats.forEach((s, k) => { won[s] = (won[s] ?? 0) + share + (k === 0 ? pot.amount - share * seats.length : 0); });
  });
  return {
    ...table, phase: 'over', pending: [], currentBet: 0, won,
    players: table.players.map((p, i) => ({ ...p, stack: p.stack + (won[i] ?? 0), bet: 0, total: 0 })),
  };
}

/** 칩을 다 잃은 사람에게 다시 채워 준다(판이 끝난 뒤에만) */
export function refill(table: ChipTable, seat: number, amount: number): ChipTable {
  if (table.phase !== 'over') return table;
  return { ...table, players: table.players.map((p, i) => (i === seat && p.stack === 0 ? { ...p, stack: amount } : p)) };
}

// ── 화면에서 칩이 움직이는 순서 ─────────────────────────────────────────────

/** 칩이 놓이는 곳 — 자리(내 칩) · 자리 앞(이번에 낸 칩) · 가운데 팟 */
export type ChipSpot = 'stack' | 'bet' | 'pot';
export interface ChipMove { seat: number; from: ChipSpot; to: ChipSpot; amount: number }

/**
 * 표가 바뀔 때 칩이 어떻게 날아가야 하나 — 차례대로 보여 줄 묶음들.
 * 자리 → 앞(베팅) → 못 맞춘 칩은 제자리로 → 가운데(돌이가 끝남) → 이긴 자리(판이 끝남). 움직일 것이 없는 묶음은 빠진다.
 */
export function chipMoves(prev: ChipTable, next: ChipTable): ChipMove[][] {
  const ended = next.phase === 'over' && prev.phase !== 'over';
  const seats = next.players.map((p, seat) => {
    const won = ended ? next.won[seat] ?? 0 : 0;
    const before = prev.players[seat];
    const spent = (before?.stack ?? 0) - p.stack + won;
    const paid = Math.max(0, spent), back = Math.max(0, -spent);
    return { seat, won, paid, back, front: (before?.bet ?? 0) + paid - back };
  });
  const collected = next.players.every((p) => p.bet === 0);
  const step = (from: ChipSpot, to: ChipSpot, amountOf: (s: typeof seats[number]) => number): ChipMove[] => (
    seats.flatMap((s) => (amountOf(s) > 0 ? [{ seat: s.seat, from, to, amount: amountOf(s) }] : []))
  );
  return [
    step('stack', 'bet', (s) => s.paid),
    collected ? step('bet', 'stack', (s) => s.back) : [],
    collected ? step('bet', 'pot', (s) => s.front) : [],
    step('pot', 'stack', (s) => s.won),
  ].filter((moves) => moves.length > 0);
}

/**
 * 금액을 칩으로 — 큰 칩부터. 너무 많으면 max 개에서 멈춘다(금액은 숫자로 따로 보인다).
 * @returns 칩 값의 번호(0 = 가장 작은 칩)들, 큰 것부터
 */
export function toChips(amount: number, values: readonly number[], max = 6): number[] {
  const chips: number[] = [];
  let left = amount;
  for (let i = values.length - 1; i >= 0; i--) {
    const value = values[i] ?? 1;
    while (left >= value && chips.length < max) { chips.push(i); left -= value; }
  }
  return chips.length === 0 && amount > 0 ? [0] : chips;
}
