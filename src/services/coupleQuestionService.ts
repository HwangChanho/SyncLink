/**
 * coupleQuestionService — 오늘의 질문(2.0)의 서버 호출만 담당한다.
 *
 *   - 상태 = 085 couple_question_state(지금 질문·답 여부·마지막 완료·콕 가능 여부)
 *   - 질문 본문 = couple_questions(4개 언어 — 번역 전 언어는 한국어로 대신)
 *   - 답 = couple_answers(상대 답은 «내가 같은 질문에 답한 뒤»에만 서버가 준다 — 083 RLS)
 *   - 콕 찌르기 = 085 nudge_couple_partner(무료 24시간 1번 · Pro 무제한 · 1분 간격)
 * 화면은 Supabase 를 직접 부르지 않고 여기를 거친다(프로젝트 규칙).
 */
import { supabase, getCurrentUserId } from '@/lib/supabase';
import type { CoupleQuestionState, NudgeBlock } from '@/lib/coupleQuestionDay';
import type { SupportedLocale } from '@/lib/i18n';
import { supa } from './space/_internals';

/** 질문 한 개(화면 언어로 고른 본문) */
export interface CoupleQuestion {
  id: number;
  body: string;
  /** 본문이 실제로 어느 언어인가(번역 전이면 'ko') — 질문 글꼴 고르기에 쓴다 */
  bodyLocale: SupportedLocale;
}

/** 한 사람의 답 */
export interface CoupleAnswer {
  id: string;
  userId: string;
  body: string;
  updatedAt: string;
}

/** 한 질문의 답 둘 */
export interface CoupleAnswerPair {
  mine: CoupleAnswer | null;
  /** 상대 답 — 내가 아직 답하지 않았으면 서버가 주지 않아 늘 null */
  partner: CoupleAnswer | null;
}

/** 콕 찌르기 실패 키(085 오류 메시지와 1:1) + 알 수 없음 */
export type CoupleNudgeErrorCode = NudgeBlock | 'not_member' | 'unknown';

const NUDGE_ERRORS: readonly CoupleNudgeErrorCode[] = [
  'no_partner', 'ended', 'no_question', 'not_answered', 'limit', 'too_soon', 'not_member',
];

/** 화면이 code 로 문구를 고르는 오류 */
export class CoupleNudgeError extends Error {
  constructor(public readonly code: CoupleNudgeErrorCode) {
    super(code);
    this.name = 'CoupleNudgeError';
  }
}

/** 085 couple_question_state 한 행 */
interface StateRow {
  current_question_id: number | null;
  me_answered: boolean;
  partner_answered: boolean;
  last_done_question_id: number | null;
  last_done_at: string | null;
  done_count: number;
  nudge_block: string | null;
}

/** couple_questions 한 행 */
interface QuestionRow {
  id: number;
  body_ko: string;
  body_en: string | null;
  body_ja: string | null;
  body_zh: string | null;
}

/** couple_answers 한 행(쓰는 칸만) */
interface AnswerRow {
  id: string;
  user_id: string;
  body: string;
  updated_at: string;
}

/**
 * 로그인한 사용자 id. 없으면 오류(이 서비스는 로그인 뒤에만 쓴다).
 * @returns 사용자 id
 */
async function requireUserId(): Promise<string> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('로그인이 필요합니다.');
  return userId;
}

/**
 * 오늘의 질문 상태(호출자 기준).
 * @param spaceId - 커플 공간 id
 * @returns 상태
 */
export async function getQuestionState(spaceId: string): Promise<CoupleQuestionState> {
  await requireUserId();
  const { data, error } = await supa.rpc('couple_question_state', { p_space: spaceId }) as {
    data: StateRow[] | null; error: { message?: string } | null;
  };
  if (error) throw new Error(error.message ?? 'couple_question_state 실패');
  const row = data?.[0];
  if (!row) throw new Error('couple_question_state: 빈 결과');
  return {
    currentQuestionId: row.current_question_id,
    meAnswered: row.me_answered,
    partnerAnswered: row.partner_answered,
    lastDoneQuestionId: row.last_done_question_id,
    lastDoneAt: row.last_done_at,
    doneCount: row.done_count,
    nudgeBlock: (row.nudge_block as NudgeBlock | null) ?? null,
  };
}

/**
 * 질문 본문 — 화면 언어 본문이 없으면(번역 전) 한국어 원문.
 * @param questionId - 질문 id
 * @param locale     - 화면 언어
 * @returns 질문, 없으면 null
 */
export async function getQuestion(questionId: number, locale: SupportedLocale): Promise<CoupleQuestion | null> {
  const { data, error } = await supa
    .from('couple_questions').select('id, body_ko, body_en, body_ja, body_zh').eq('id', questionId).limit(1) as {
      data: QuestionRow[] | null; error: Error | null;
    };
  if (error) throw error;
  const row = data?.[0];
  if (!row) return null;
  return toQuestion(row, locale);
}

/** 화면 언어 본문이 없으면(번역 전) 한국어 원문 */
function toQuestion(row: QuestionRow, locale: SupportedLocale): CoupleQuestion {
  const byLocale: Record<SupportedLocale, string | null> = {
    ko: row.body_ko, en: row.body_en, ja: row.body_ja, zh: row.body_zh,
  };
  const localized = byLocale[locale];
  return localized
    ? { id: row.id, body: localized, bodyLocale: locale }
    : { id: row.id, body: row.body_ko, bodyLocale: 'ko' };
}

/**
 * 한 질문의 답 둘(내 것 · 상대 것).
 * @param spaceId    - 커플 공간 id
 * @param questionId - 질문 id
 * @returns 내 답과 상대 답(서버가 보여 주는 만큼)
 */
export async function getAnswers(spaceId: string, questionId: number): Promise<CoupleAnswerPair> {
  const userId = await requireUserId();
  const { data, error } = await supa
    .from('couple_answers').select('id, user_id, body, updated_at')
    .eq('space_id', spaceId).eq('question_id', questionId) as { data: AnswerRow[] | null; error: Error | null };
  if (error) throw error;
  const toAnswer = (r: AnswerRow): CoupleAnswer => ({ id: r.id, userId: r.user_id, body: r.body, updatedAt: r.updated_at });
  const rows = data ?? [];
  const mine = rows.find((r) => r.user_id === userId);
  const partner = rows.find((r) => r.user_id !== userId);
  return { mine: mine ? toAnswer(mine) : null, partner: partner ? toAnswer(partner) : null };
}

/** 둘 다 답한 질문 하나 */
export interface OpenedAnswer {
  question: CoupleQuestion;
  mine: string;
  partner: string;
}

/**
 * 둘 다 답한 질문 전부 — 최근 질문부터(질문은 순번대로 나온다).
 * 질문은 120개라 나누어 읽지 않는다.
 * @param spaceId - 커플 공간 id
 * @param locale  - 화면 언어
 */
export async function listOpenedAnswers(spaceId: string, locale: SupportedLocale): Promise<OpenedAnswer[]> {
  const userId = await requireUserId();
  const { data, error } = await supa
    .from('couple_answers').select('user_id, body, question:couple_questions(id, body_ko, body_en, body_ja, body_zh)')
    .eq('space_id', spaceId).order('question_id', { ascending: false }) as {
      data: { user_id: string; body: string; question: QuestionRow }[] | null; error: Error | null;
    };
  if (error) throw error;
  const byQuestion = new Map<number, { question: CoupleQuestion; mine?: string; partner?: string }>();
  for (const row of data ?? []) {
    const pair = byQuestion.get(row.question.id) ?? { question: toQuestion(row.question, locale) };
    pair[row.user_id === userId ? 'mine' : 'partner'] = row.body;
    byQuestion.set(row.question.id, pair);
  }
  return [...byQuestion.values()].filter((p): p is OpenedAnswer => p.mine != null && p.partner != null);
}

/**
 * 답 쓰기 — 처음이면 새로, 이미 있으면 고친다(한 사람 한 질문 하나, 083 unique).
 * @param spaceId    - 커플 공간 id
 * @param questionId - 질문 id
 * @param body       - 답(앞뒤 공백 제거 뒤 1~2000자 — DB 제약과 같다)
 */
export async function saveAnswer(spaceId: string, questionId: number, body: string): Promise<void> {
  const userId = await requireUserId();
  const text = body.trim();
  if (text.length === 0 || text.length > 2000) throw new Error('답은 1~2000자');
  const { error } = await supa
    .from('couple_answers')
    .upsert(
      { space_id: spaceId, question_id: questionId, user_id: userId, body: text },
      { onConflict: 'space_id,question_id,user_id' },
    ) as { error: Error | null };
  if (error) throw error;
}

/**
 * 콕 찌르기 — 상대에게 «답해 주세요» 알림(서버가 검사·기록·알림 큐까지).
 * @param spaceId - 커플 공간 id
 * @throws CoupleNudgeError — code 로 화면 문구를 고른다
 */
export async function nudgePartner(spaceId: string): Promise<void> {
  await requireUserId();
  const { error } = await supa.rpc('nudge_couple_partner', { p_space: spaceId }) as {
    error: { message?: string } | null;
  };
  if (!error) return;
  const msg = (error.message ?? '').trim();
  const code = NUDGE_ERRORS.find((k) => k === msg) ?? 'unknown';
  throw new CoupleNudgeError(code);
}

/**
 * 답 변화 구독 — 상대가 답하는 순간(내가 이미 답했다면 서버가 그 줄을 보내 준다) 화면을 다시 읽게 한다.
 * 내가 아직 답하지 않았으면 상대 답 줄은 RLS 때문에 오지 않는다 → 화면은 앞으로 올 때도 다시 읽는다.
 *
 * @param spaceId  - 커플 공간 id
 * @param onChange - 답이 생기거나 고쳐졌을 때
 * @returns 구독 해제 함수
 */
export function subscribeToAnswers(spaceId: string, onChange: () => void): () => void {
  // 채널 이름에 고유 접미사 — 같은 이름 postgres_changes 채널이 겹치면 크래시가 났던 전례(spaceMessageService)
  const channelName = `couple-answers:${spaceId}:${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const channel = supabase
    .channel(channelName)
    .on(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      'postgres_changes' as any,
      { event: '*', schema: 'public', table: 'couple_answers', filter: `space_id=eq.${spaceId}` },
      () => onChange(),
    )
    .subscribe();
  return () => {
    void supabase.removeChannel(channel);
  };
}
