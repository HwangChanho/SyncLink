/** chipTable — 블라인드·차례·레이즈·사이드 팟·나누기 */
import { act, award, canRaiseTo, chipMoves, chipPots, deal, newChipTable, potTotal, refill, toCall, toChips, turnOf, type ChipTable } from '@/lib/chipTable';

const sum = (t: ChipTable) => t.players.reduce((n, p) => n + p.stack + p.total, 0);
const call = (t: ChipTable) => act(t, { kind: 'call' });
const fold = (t: ChipTable) => act(t, { kind: 'fold' });
const raise = (t: ChipTable, to: number) => act(t, { kind: 'raise', to });

describe('칩 테이블', () => {
  it('세 명: 딜러 다음이 스몰·빅, 빅 다음이 먼저 · 빅은 체크할 차례가 한 번 더', () => {
    let t = newChipTable(['a', 'b', 'c'], 1000, 10);
    expect([t.dealer, t.players.map((p) => p.bet), turnOf(t)]).toEqual([0, [0, 5, 10], 0]);
    t = call(call(t));
    expect([turnOf(t), toCall(t), t.street]).toEqual([2, 0, 0]);
    t = call(t);
    expect([t.street, turnOf(t), potTotal(t)]).toEqual([1, 1, 30]);
  });

  it('두 명: 딜러가 스몰이고 먼저, 플랍부터는 빅이 먼저', () => {
    let t = newChipTable(['a', 'b'], 1000, 10);
    expect([t.dealer, t.players.map((p) => p.bet), turnOf(t)]).toEqual([0, [5, 10], 0]);
    t = call(call(t));
    expect([t.street, turnOf(t)]).toEqual([1, 1]);
  });

  it('레이즈하면 모두 다시 · 최소 레이즈를 못 채우면 안 됨', () => {
    let t = newChipTable(['a', 'b', 'c'], 1000, 10);
    expect([canRaiseTo(t, 15), canRaiseTo(t, 20), canRaiseTo(t, 1001)]).toEqual([false, true, false]);
    expect(raise(t, 15)).toBe(t);
    t = raise(t, 50);
    expect([t.pending, canRaiseTo(t, 89), canRaiseTo(t, 90)]).toEqual([[1, 2], false, true]);
  });

  it('모두 접으면 남은 사람이 바로 가져간다', () => {
    const t = fold(fold(newChipTable(['a', 'b', 'c'], 1000, 10)));
    expect([t.phase, t.won, t.players.map((p) => p.stack)]).toEqual(['over', [0, 0, 15], [1000, 995, 1005]]);
  });

  it('올인이 서로 다르면 사이드 팟 · 못 맞춘 칩은 돌려받는다', () => {
    let t = newChipTable(['a', 'b', 'c'], 1000, 0);
    t = { ...t, players: t.players.map((p, i) => ({ ...p, stack: [1000, 100, 400][i] ?? 0 })) };
    t = call(call(raise(t, 100)));            // b 올인 100 → c·a 콜 → 플랍
    t = call(raise(t, 300));                  // c 올인 300 → a 콜
    expect(t.phase).toBe('show');
    expect(chipPots(t)).toEqual([{ amount: 300, eligible: [0, 1, 2] }, { amount: 600, eligible: [0, 2] }]);
    const over = award(t, [[1], [2]]);
    expect(over.players.map((p) => p.stack)).toEqual([600, 300, 600]);
    const big = raise(newChipTable(['a', 'b'], 1000, 0), 1000);
    const short = call({ ...big, players: big.players.map((p, i) => (i === 0 ? { ...p, stack: 200 } : p)) });
    expect([short.phase, chipPots(short).map((p) => [p.amount, p.eligible])]).toEqual(['show', [[400, [0, 1]]]]);
    expect(award(short, [[0]]).players.map((p) => p.stack)).toEqual([400, 800]);
  });

  it('비기면 나누고 남는 칩은 딜러 다음 자리 · 칩은 늘거나 줄지 않는다', () => {
    let t = newChipTable(['a', 'b', 'c'], 1000, 10);
    t = fold(call(raise(t, 25)));             // a 25, b 25, c(빅 10) 접음
    while (t.phase === 'bet') t = call(t);
    const over = award(t, [[0, 1]]);
    expect([over.won, sum(over)]).toEqual([[30, 30, 0], 3000]);
  });

  it('칩이 없는 사람은 쉬고, 채우면 다시 들어온다', () => {
    let t = newChipTable(['a', 'b', 'c'], 1000, 10);
    t = { ...fold(fold(t)) };
    t = { ...t, players: t.players.map((p, i) => (i === 1 ? { ...p, stack: 0 } : p)) };
    const without = deal(t);
    expect([without.players[1]?.folded, without.dealer, without.pending.includes(1)]).toEqual([true, 2, false]);
    expect(deal(refill(t, 1, 1000)).dealer).toBe(1);
  });

  it('아무렇게나 3천 판을 쳐도 칩 합이 그대로이고 끝난다', () => {
    let seed = 7;
    const rnd = (n: number) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
    for (let g = 0; g < 100; g++) {
      const n = 2 + (g % 7);
      let t = newChipTable(Array.from({ length: n }, (_, i) => String(i)), 1000, [0, 10, 50][g % 3] ?? 0);
      for (let h = 0; h < 30; h++) {
        let steps = 0;
        while (t.phase === 'bet') {
          const r = rnd(10);
          const p = t.players[turnOf(t) ?? 0]!;
          const next = r < 2 ? fold(t) : r < 4 ? raise(t, r === 2 ? p.bet + p.stack : t.currentBet + t.minRaise) : call(t);
          t = next === t ? call(t) : next;
          if (++steps > 500) throw new Error('안 끝남');
        }
        if (t.phase === 'show') t = award(t, chipPots(t).map((pot) => [pot.eligible[rnd(pot.eligible.length)]!]));
        expect(sum(t)).toBe(n * 1000);
        const again = deal(t);
        if (again === t) break;
        t = again;
      }
    }
  });

  it('칩이 날아가는 순서: 낸 칩 → 가운데 → 이긴 자리', () => {
    const start = newChipTable(['a', 'b'], 1000, 10);           // a 5, b 10
    const called = call(start);
    expect(chipMoves(start, called)).toEqual([[{ seat: 0, from: 'stack', to: 'bet', amount: 5 }]]);
    const flop = call(called);
    expect(chipMoves(called, flop)).toEqual([[{ seat: 0, from: 'bet', to: 'pot', amount: 10 }, { seat: 1, from: 'bet', to: 'pot', amount: 10 }]]);
    const bet = raise(flop, 100);
    expect(chipMoves(bet, fold(bet))).toEqual([[{ seat: 1, from: 'bet', to: 'pot', amount: 100 }], [{ seat: 1, from: 'pot', to: 'stack', amount: 120 }]]);
  });

  it('금액을 큰 칩부터 나눈다', () => {
    expect(toChips(130, [5, 25, 100, 500])).toEqual([2, 1, 0]);
    expect(toChips(9000, [5, 25, 100, 500])).toHaveLength(6);
    expect([toChips(3, [5, 25]), toChips(0, [5, 25])]).toEqual([[0], []]);
  });

  it('아무도 걸지 않은 판은 바로 끝난다', () => {
    let t = newChipTable(['a', 'b'], 1000, 0);
    for (let i = 0; i < 8; i++) t = call(t);
    expect([t.phase, t.won, t.players.map((p) => p.stack)]).toEqual(['over', [0, 0], [1000, 1000]]);
  });

  it('상대가 못 맞춘 칩은 카드를 펴기 전에 돌려받고, 이긴 것으로 치지 않는다', () => {
    const start = newChipTable(['a', 'b'], 1000, 0);
    const uneven = { ...start, players: start.players.map((p, i) => (i === 0 ? { ...p, stack: 100 } : p)) };
    const bet = raise(uneven, 1000);                               // b 올인 1000
    const show = call(bet);                                       // a 올인 100
    expect([show.phase, show.players.map((p) => p.stack), chipPots(show)]).toEqual(['show', [0, 900], [{ amount: 200, eligible: [0, 1] }]]);
    expect(chipMoves(bet, show)).toEqual([
      [{ seat: 0, from: 'stack', to: 'bet', amount: 100 }],
      [{ seat: 1, from: 'bet', to: 'stack', amount: 900 }],
      [{ seat: 0, from: 'bet', to: 'pot', amount: 100 }, { seat: 1, from: 'bet', to: 'pot', amount: 100 }],
    ]);
    expect(award(show, [[0]]).won).toEqual([200, 0]);
  });

  it('빅 블라인드가 스몰 블라인드보다 적게 올인하면 더 묻지 않는다', () => {
    const start = newChipTable(['a', 'b'], 1000, 10);
    const over = { ...start, phase: 'over' as const, players: start.players.map((p, i) => ({ ...p, bet: 0, total: 0, stack: i === 0 ? 3 : 1000 })) };
    const t = deal(over);                                         // 이번에는 b 가 딜러·스몰, a 가 빅
    expect([t.phase, t.players.map((p) => p.stack), chipPots(t)]).toEqual(['show', [0, 997], [{ amount: 6, eligible: [0, 1] }]]);
  });
});
