/**
 * __tests__/services/aiService.test.ts
 *
 * TASK-311: AI Service Test Suite (QA)
 *
 * 커버리지:
 *  parseNaturalLanguage — 늘 AI 를 부른다. 앱 쪽 한도는 여기서 세지 않는다(subscriptionStore.canUseAI),
 *                         서버가 한도로 거절하면 로컬 파서로 대신, 오류는 번역된 문구로
 *
 * ── Mock 구조 ─────────────────────────────────────────────────────────────────
 *  @/lib/nlParser       — parseMultiple 반환값으로 confidence 레벨 제어
 *  @/lib/supabase       — supabase.functions.invoke 호출 여부 및 반환값 제어
 *
 * @task TASK-311
 * @depends TASK-301 (aiService.ts implementation)
 */

// ─── Mock 선언 (hoisted — import 보다 앞에 위치해야 함) ───────────────────────

jest.mock('@/lib/nlParser', () => ({
  parseMultiple: jest.fn(),
}));

jest.mock('@/lib/supabase', () => ({
  supabase: {
    functions: {
      invoke: jest.fn(),
    },
  },
  getCurrentUserId: jest.fn().mockResolvedValue('user-123'),
}));

// ─── Imports ──────────────────────────────────────────────────────────────────

import { supabase } from '@/lib/supabase';
import { parseMultiple } from '@/lib/nlParser';
import { localIsoWithOffset, parseNaturalLanguage, parseNaturalLanguageWithImages } from '@/services/aiService';
import { t } from '@/lib/i18n';
import type { NLParseResult } from '@/types';

// ─── 헬퍼 ────────────────────────────────────────────────────────────────────

/**
 * 지정 confidence를 반환하는 NLParseResult 픽스처.
 * high/medium: title 필드 포함, low: parsed 비어 있음.
 */
function makeLocalResult(confidence: NLParseResult['confidence']): NLParseResult {
  return {
    parsed: confidence !== 'low'
      ? { title: { value: '테스트 미팅', confidence } }
      : {},
    confidence,
    source: 'local',
    rawInput: '테스트 입력',
    processingMs: 1,
  };
}

/**
 * Edge Function 성공 응답 mock 값 생성.
 */
function makeAiResponse(overrides?: Partial<NLParseResult>) {
  const result: NLParseResult = {
    parsed: { title: { value: 'AI 파싱 미팅', confidence: 'high' } },
    confidence: 'high',
    source: 'ai',
    rawInput: '테스트 입력',
    processingMs: null,
    ...overrides,
  };
  return { data: { result, tokensUsed: 50 }, error: null };
}

/** 서버가 오류 상태로 답한 모양 — functions.invoke 는 error.context 에 Response 를 담는다 */
function makeHttpError(status: number, reason: string) {
  const error = Object.assign(new Error('Edge Function returned a non-2xx status code'), {
    context: { status, json: () => Promise.resolve({ error: reason }) },
  });
  return { data: null, error } as unknown as Awaited<ReturnType<typeof supabase.functions.invoke>>;
}

// ─── 타입 단언 헬퍼 ───────────────────────────────────────────────────────────

const mockParseMultiple = parseMultiple as jest.MockedFunction<typeof parseMultiple>;
const mockFunctionsInvoke = supabase.functions.invoke as jest.MockedFunction<
  typeof supabase.functions.invoke
>;

// ─── parseNaturalLanguage ─────────────────────────────────────────────────────

describe('parseNaturalLanguage', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  // v1.2.9 — LEAD 결정으로 로컬 정규식 파서를 걷어내고 모든 텍스트 입력을 AI 로
  // 통일했다(regex 가 "6~9시" 같은 경계 패턴을 놓치고 title 잔여물도 흘렸다).
  // 그래서 로컬 confidence 가 high/medium 이어도 AI 를 부른다 — 기기 안 규칙은
  // 서버가 한도로 거절했을 때 대신 읽는 용도로만 남아 있다.
  test('confidence=high 여도 AI 를 호출한다 (v1.2.9~ AI 통일)', async () => {
    mockParseMultiple.mockReturnValue([makeLocalResult('high')]);
    mockFunctionsInvoke.mockResolvedValue(makeAiResponse());

    const result = await parseNaturalLanguage('내일 오후 3시 미팅');

    expect(mockFunctionsInvoke).toHaveBeenCalledTimes(1);
    expect(result.source).toBe('ai');
  });

  // 12-21 — 여기에도 하루 5회 검사가 있어 Pro·광고로 받은 사람까지 6번째부터 막혔다.
  test('하루에 몇 번을 부르든 앱에서 막지 않는다(한도는 canUseAI·서버가 본다)', async () => {
    mockFunctionsInvoke.mockResolvedValue(makeAiResponse());
    for (let i = 0; i < 8; i++) {
      const result = await parseNaturalLanguage('뭔가 있었는데');
      expect(result.error).toBeUndefined();
    }
    expect(mockFunctionsInvoke).toHaveBeenCalledTimes(8);
  });

  test('서버 한도(429) + 로컬이 읽을 수 있으면 → 로컬 결과로 대신한다', async () => {
    mockFunctionsInvoke.mockResolvedValue(makeHttpError(429, 'quota_free_daily'));
    mockParseMultiple.mockReturnValue([makeLocalResult('medium')]);

    const result = await parseNaturalLanguage('내일 점심');

    expect(result.source).toBe('local');
    expect(result.error).toBeUndefined();
  });

  test.each([
    ['무료 하루 한도', 429, 'quota_free_daily', 'ai.quota_exceeded_title'],
    ['Pro 시간 한도 — 오늘 다 쓴 게 아니다', 429, 'quota_pro_hourly', 'couple.err_unknown'],
    ['AI 일시 중단', 503, 'ai_unavailable', 'nl.ai_unavailable'],
    ['그 밖의 서버 오류', 500, 'internal', 'couple.err_unknown'],
  ])('%s → 번역된 문구', async (_name, status, reason, key) => {
    mockFunctionsInvoke.mockResolvedValue(makeHttpError(status, reason));
    mockParseMultiple.mockReturnValue([makeLocalResult('low')]);

    const result = await parseNaturalLanguage('뭔가 있었는데');

    expect(result.confidence).toBe('low');
    expect(result.error).toBe(t(key));
    expect(result.error).not.toBe(key); // 문구가 실제로 있다
  });

  test('confidence=low → supabase.functions.invoke 호출', async () => {
    mockParseMultiple.mockReturnValue([makeLocalResult('low')]);
    mockFunctionsInvoke.mockResolvedValue(makeAiResponse());

    const result = await parseNaturalLanguage('뭔가 있었는데');

    expect(mockFunctionsInvoke).toHaveBeenCalledTimes(1);
    expect(mockFunctionsInvoke).toHaveBeenCalledWith(
      'parse-event',
      expect.objectContaining({ body: expect.any(Object) }),
    );
    expect(result.source).toBe('ai');
  });

  test('Edge Function 오류 → error 필드 포함 결과 반환 (앱 크래시 없음)', async () => {
    mockParseMultiple.mockReturnValue([makeLocalResult('low')]);
    mockFunctionsInvoke.mockResolvedValue({
      data: null,
      error: new Error('Network error'),
    });

    const result = await parseNaturalLanguage('뭔가 있었는데');

    // 에러가 있어도 항상 NLParseResult 구조를 반환 · 영어 원문은 보이지 않는다
    expect(result.error).toBe(t('couple.err_unknown'));
    expect(result).toHaveProperty('parsed');
    expect(result).toHaveProperty('confidence');
  });

  test('API 키가 invoke 요청 body에 포함되지 않음 (Edge Function 경유 확인)', async () => {
    mockParseMultiple.mockReturnValue([makeLocalResult('low')]);
    mockFunctionsInvoke.mockResolvedValue(makeAiResponse());

    await parseNaturalLanguage('뭔가 있었는데');

    const callBody = (mockFunctionsInvoke.mock.calls[0][1] as { body?: unknown })?.body;
    const bodyStr = JSON.stringify(callBody ?? {});
    // Claude API 키나 anthropic 관련 정보가 클라이언트에서 전송되면 안 됨
    expect(bodyStr).not.toContain('anthropic');
    expect(bodyStr).not.toContain('api_key');
  });
});

describe('localIsoWithOffset', () => {
  it('같은 순간을 기기 시간대로 적는다 — UTC(Z)로 보내면 새벽에 «오늘»이 어긋난다', () => {
    const now = new Date(2026, 11, 23, 1, 2, 3);
    const iso = localIsoWithOffset(now);
    expect(iso).toMatch(/^2026-12-23T01:02:03[+-]\d{2}:\d{2}$/);
    expect(new Date(iso).getTime()).toBe(now.getTime());
  });
});

describe('일정을 못 찾은 답', () => {
  it('오류가 아니라 noEventFound 로 돌려준다', async () => {
    (supabase.functions.invoke as jest.Mock).mockResolvedValue({
      data: { result: { parsed: {}, confidence: 'low', noEventFound: true, error: '일정 없음' }, tokensUsed: 1 }, error: null,
    });
    const results = await parseNaturalLanguageWithImages('사진');
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({ noEventFound: true });
    expect(results[0]?.error).toBeUndefined();
  });
});
