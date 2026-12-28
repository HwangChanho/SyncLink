/**
 * 둘 중 하나 — 문제 글이 네 언어 모두 있는지, 오늘 무엇을 보여 주는지.
 */
import { BALANCE_PAIRS, SPICY_PAIRS, balanceToday, type BalanceState } from '@/lib/coupleBalance';

const now = new Date(2026, 11, 25, 12);
const state = (over: Partial<BalanceState> = {}): BalanceState => ({ round: 3, mine: null, partnerPicked: false, last: null, spicyMine: false, spicyOn: false, ...over });
const last = (doneAt: Date) => ({ round: 2, mine: 0 as const, partner: 1 as const, doneAt: doneAt.toISOString() });

it.each([['원래', BALANCE_PAIRS, 60], ['매운맛', SPICY_PAIRS, 30]] as const)('%s 문제 — 네 언어 모두 서로 다른 두 칸이 있고 겹치는 문제가 없다', (_name, pairs, count) => {
  expect(pairs).toHaveLength(count);
  for (const l of ['ko', 'en', 'ja', 'zh'] as const) {
    for (const pair of pairs) {
      expect(pair[l][0].trim() && pair[l][1].trim()).toBeTruthy();
      expect(pair[l][0]).not.toBe(pair[l][1]);
    }
    expect(new Set(pairs.map((x) => [...x[l]].sort().join('|'))).size).toBe(count);
  }
});

it('오늘 둘 다 끝냈으면 그 결과를 보여 준다', () => {
  expect(balanceToday(state({ last: last(new Date(2026, 11, 25, 0, 1)) }), now)).toMatchObject({ round: 2, mine: 0, partner: 1 });
});

it('어제 끝냈으면 새 문제다 — 상대가 골랐어도 무엇인지는 없다', () => {
  expect(balanceToday(state({ partnerPicked: true, last: last(new Date(2026, 11, 24, 23, 59)) }), now))
    .toMatchObject({ round: 3, mine: null, partner: null, partnerPicked: true });
});

it('글이 없는 번호면 보여 주지 않는다', () => {
  expect(balanceToday(state({ round: 61 }), now)).toBeNull();
});

it('1001번부터는 매운맛 글을 보여 주고, 마지막 다음 번호는 보여 주지 않는다', () => {
  expect(balanceToday(state({ round: 1001 }), now)?.pair).toBe(SPICY_PAIRS[0]);
  expect(balanceToday(state({ round: 1030 }), now)?.pair).toBe(SPICY_PAIRS[29]);
  expect(balanceToday(state({ round: 1031 }), now)).toBeNull();
});
