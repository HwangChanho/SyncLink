/**
 * 둘 중 하나 — 문제 글이 네 언어 모두 있는지, 오늘 무엇을 보여 주는지.
 */
import { BALANCE_PAIRS, balanceToday, type BalanceState } from '@/lib/coupleBalance';

const now = new Date(2026, 11, 25, 12);
const state = (over: Partial<BalanceState> = {}): BalanceState => ({ round: 3, mine: null, partnerPicked: false, last: null, ...over });
const last = (doneAt: Date) => ({ round: 2, mine: 0 as const, partner: 1 as const, doneAt: doneAt.toISOString() });

it('문제 60개 — 네 언어 모두 서로 다른 두 칸이 있고 겹치는 문제가 없다', () => {
  expect(BALANCE_PAIRS).toHaveLength(60);
  for (const l of ['ko', 'en', 'ja', 'zh'] as const) {
    for (const pair of BALANCE_PAIRS) {
      expect(pair[l][0].trim() && pair[l][1].trim()).toBeTruthy();
      expect(pair[l][0]).not.toBe(pair[l][1]);
    }
    expect(new Set(BALANCE_PAIRS.map((x) => [...x[l]].sort().join('|'))).size).toBe(60);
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
