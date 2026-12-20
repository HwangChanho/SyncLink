/**
 * lib/coupleQuestionDay 시험 — 오늘의 질문 보여 주기(LEAD 12-21: 둘 다 답한 다음 날 0시에 새 질문).
 * 완료 시각은 지역 시간으로 만든 Date 의 ISO 문자열로 넣어, 시험 기기 시간대와 무관하게 «같은 지역 날짜»를 비교한다.
 */
import { pickQuestionView, type CoupleQuestionState } from '@/lib/coupleQuestionDay';

/** 기본 상태(질문 1번, 아무도 안 답함)에 바꿀 칸만 덮는다 */
function state(over: Partial<CoupleQuestionState> = {}): CoupleQuestionState {
  return {
    currentQuestionId: 1,
    meAnswered: false,
    partnerAnswered: false,
    lastDoneQuestionId: null,
    lastDoneAt: null,
    doneCount: 0,
    nudgeBlock: 'not_answered',
    ...over,
  };
}

/** 지역 시각 → ISO(서버가 주는 timestamptz 모양) */
const iso = (y: number, mo: number, d: number, h: number, mi = 0) => new Date(y, mo, d, h, mi).toISOString();

describe('pickQuestionView', () => {
  const now = new Date(2026, 11, 21, 10, 0); // 12월 21일 오전 10시(지역)

  it('아무도 안 답했으면 내 차례', () => {
    expect(pickQuestionView(state(), now)).toEqual({ kind: 'answer', questionId: 1, partnerAnswered: false });
  });

  it('상대만 답했으면 내 차례 + 상대 답함 표시', () => {
    expect(pickQuestionView(state({ partnerAnswered: true }), now))
      .toEqual({ kind: 'answer', questionId: 1, partnerAnswered: true });
  });

  it('나만 답했으면 상대 기다림', () => {
    expect(pickQuestionView(state({ meAnswered: true, nudgeBlock: null }), now)).toEqual({ kind: 'waiting', questionId: 1 });
  });

  it('오늘 둘 다 답했으면 그 질문이 열린 채로 하루 — 다음 질문은 아직', () => {
    const s = state({ currentQuestionId: 2, lastDoneQuestionId: 1, lastDoneAt: iso(2026, 11, 21, 0, 5), doneCount: 1 });
    expect(pickQuestionView(s, now)).toEqual({ kind: 'opened', questionId: 1 });
  });

  it('오늘 밤 23:59 에 끝냈어도 그날은 열린 질문', () => {
    const s = state({ currentQuestionId: 2, lastDoneQuestionId: 1, lastDoneAt: iso(2026, 11, 21, 23, 59), doneCount: 1 });
    expect(pickQuestionView(s, new Date(2026, 11, 21, 23, 59, 30))).toEqual({ kind: 'opened', questionId: 1 });
  });

  it('어제 둘 다 답했으면 오늘 0시부터 새 질문', () => {
    const s = state({ currentQuestionId: 2, lastDoneQuestionId: 1, lastDoneAt: iso(2026, 11, 20, 23, 59), doneCount: 1 });
    expect(pickQuestionView(s, new Date(2026, 11, 21, 0, 0))).toEqual({ kind: 'answer', questionId: 2, partnerAnswered: false });
  });

  it('질문이 없으면 none', () => {
    expect(pickQuestionView(state({ currentQuestionId: null, nudgeBlock: 'no_question' }), now)).toEqual({ kind: 'none' });
  });

  it('마지막 질문까지 끝낸 날은 열린 질문, 다음 날은 none', () => {
    const s = state({ currentQuestionId: null, lastDoneQuestionId: 120, lastDoneAt: iso(2026, 11, 21, 8), doneCount: 120 });
    expect(pickQuestionView(s, now)).toEqual({ kind: 'opened', questionId: 120 });
    expect(pickQuestionView(s, new Date(2026, 11, 22, 0, 1))).toEqual({ kind: 'none' });
  });

  it('완료 시각이 깨진 값이면 무시하고 지금 질문', () => {
    const s = state({ currentQuestionId: 2, lastDoneQuestionId: 1, lastDoneAt: 'not-a-date', doneCount: 1 });
    expect(pickQuestionView(s, now)).toEqual({ kind: 'answer', questionId: 2, partnerAnswered: false });
  });
});
