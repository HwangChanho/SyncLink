/**
 * coupleQuestionDay — «오늘 어떤 질문을 어떤 상태로 보여 줄까»(2.0 오늘의 질문).
 *
 * 🔑 규칙(LEAD 12-21): 둘 다 답해야 다음 질문 · 새 질문은 둘 다 답한 **다음 날 0시(기기 시간)**.
 *   서버(085 couple_question_state)는 «지금 질문(둘 다 답하지 않은 가장 앞)»과 «마지막으로 둘 다 답한 질문·시각»만 준다.
 *   오늘 둘 다 끝냈다면 오늘은 그 질문(서로의 답)을 계속 보여 주고, 지금 질문은 내일 연다.
 *   «오늘»은 기기 지역 날짜다(서버는 사용자 시간대를 모른다 — 앱의 다른 날짜 계산과 같다).
 */
import { toDateKey } from './calendarRange';

/** 콕 찌르기를 못 하는 이유(085 nudge_block 과 1:1). null = 할 수 있음 */
export type NudgeBlock = 'no_partner' | 'ended' | 'no_question' | 'not_answered' | 'limit' | 'too_soon';

/** 서버 상태(085 couple_question_state 한 행을 앱 이름으로) */
export interface CoupleQuestionState {
  /** 둘 다 답하지 않은 가장 앞 질문 — 질문이 없거나 다 끝났으면 null */
  currentQuestionId: number | null;
  /** 지금 질문에 내가 답했나 */
  meAnswered: boolean;
  /** 지금 질문에 상대가 답했나(내용은 내가 답한 뒤에만 보인다) */
  partnerAnswered: boolean;
  /** 마지막으로 둘 다 답한 질문 */
  lastDoneQuestionId: number | null;
  /** 그 질문의 두 번째 답 시각(ISO) */
  lastDoneAt: string | null;
  /** 둘 다 답한 질문 수 */
  doneCount: number;
  /** 콕 찌르기를 못 하는 이유 */
  nudgeBlock: NudgeBlock | null;
}

/** 오늘 보여 줄 모습 */
export type QuestionView =
  /** 질문이 아직 없음(준비 중) 또는 모두 끝남 */
  | { kind: 'none' }
  /** 내가 답할 차례 — partnerAnswered 면 «상대는 이미 답했어요»(봉투에 표시) */
  | { kind: 'answer'; questionId: number; partnerAnswered: boolean }
  /** 나는 답했고 상대를 기다림(콕 찌르기) */
  | { kind: 'waiting'; questionId: number }
  /** 오늘 둘 다 답함 — 서로의 답이 열림 · 다음 질문은 내일 */
  | { kind: 'opened'; questionId: number };

/**
 * 서버 상태와 지금 시각으로 오늘 보여 줄 모습을 고른다.
 *
 * @param state - 085 상태
 * @param now   - 지금(시험용 주입). 기본 = 지금
 * @returns 오늘 보여 줄 질문과 상태
 */
export function pickQuestionView(state: CoupleQuestionState, now: Date = new Date()): QuestionView {
  // 1) 오늘(기기 날짜) 둘 다 끝낸 질문이 있으면 그것을 하루 동안 보여 준다
  if (state.lastDoneQuestionId != null && state.lastDoneAt) {
    const doneAt = new Date(state.lastDoneAt);
    if (!Number.isNaN(doneAt.getTime()) && toDateKey(doneAt) === toDateKey(now)) {
      return { kind: 'opened', questionId: state.lastDoneQuestionId };
    }
  }
  // 2) 그 밖에는 지금 질문
  if (state.currentQuestionId == null) return { kind: 'none' };
  if (!state.meAnswered) {
    return { kind: 'answer', questionId: state.currentQuestionId, partnerAnswered: state.partnerAnswered };
  }
  return { kind: 'waiting', questionId: state.currentQuestionId };
}
