/**
 * AI service — orchestrates NL parsing.
 *
 * The Edge Function acts as a secure proxy — the Claude API key NEVER
 * leaves the server. This file only calls the Edge Function endpoint.
 *
 * 하루 한도는 여기서 세지 않는다 — 앱은 subscriptionStore.canUseAI(Pro·광고 횟수를 앎),
 * 서버는 _shared/quota.ts 가 막는다. 예전엔 여기에도 5회 검사가 있어 Pro 도 6번째부터 막혔다(12-21).
 */

import { supabase } from '@/lib/supabase';
import { parseLocally, parseMultiple } from '@/lib/nlParser';
import { EDGE_FUNCTIONS } from '@/constants/config';
import { formatLocalDate } from '@/lib/coupleDays';
import i18n, { t } from '@/lib/i18n';
import type { NLParseResult, AiParseResponse } from '@/types';

/**
 * 지금 시각을 기기 시간대가 붙은 글자로 만든다(예: 2026-12-23T15:00:00+09:00).
 * UTC(…Z)로 보내면 서버의 AI 가 새벽·아침에 «오늘·내일»을 하루 어긋나게 읽는다.
 * @param now - 바꿀 시각
 */
export function localIsoWithOffset(now: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const offset = -now.getTimezoneOffset(); // 분. 한국 = 540
  const abs = Math.abs(offset);
  return `${formatLocalDate(now)}T${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}`
    + `${offset < 0 ? '-' : '+'}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

/** callEdgeFunction 의 결과 */
interface EdgeFunctionResult {
  nlResult: NLParseResult;
  /**
   * v1.4.11 — 사진 여러 장에서 일정이 2건 이상 나온 경우 전부.
   * 1건이면 undefined (그때는 `nlResult` 하나만 쓰면 된다).
   */
  nlResults?: NLParseResult[];
  /** 서버가 하루·시간 한도로 거절했다(429·403) */
  overQuota?: boolean;
}

/** 비서에게 보낼 사진 한 장. */
export interface AiImageAttachment {
  base64: string;
  mediaType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';
}

/**
 * 한 요청에 붙일 수 있는 사진 수 (v1.4.11 — LEAD 요청으로 1 → 10).
 * parse-event Edge Fn 의 MAX_IMAGES 와 같은 값을 유지할 것.
 * 서버가 진짜 관문이고 이 상수는 UI 가 미리 막아 주기 위한 것이다.
 */
export const MAX_NL_IMAGES = 10;

// ─── Edge Function caller ─────────────────────────────────────────────────────

/**
 * Calls the parse-event Edge Function and converts the AI response into
 * an NLParseResult that matches the local parser's return shape.
 *
 * Date strings from the AI are converted to Date objects here.
 * On any network/parse failure, returns an NLParseResult with confidence='low'
 * and an error field so the caller can degrade gracefully.
 *
 * @param text - Raw user input text
 * @returns 읽은 결과. 실패면 confidence='low' 와 네 언어 안내 문구(error)가 담긴다
 */
async function callEdgeFunction(
  text: string,
  images?: AiImageAttachment[],
): Promise<EdgeFunctionResult> {
  // Build-51 — 화면 언어에 맞는 서버 지시문을 고르게 한다
  const locale = i18n.language || 'ko';

  let overQuota = false;
  let errorKey = 'couple.err_unknown';
  try {
    const { data, error } = await supabase.functions.invoke<AiParseResponse>(
      EDGE_FUNCTIONS.PARSE_EVENT,
      {
        body: {
          text,
          contextDatetime: localIsoWithOffset(new Date()),
          locale,
          // v1.4.11 — 사진은 배열로 보낸다. 서버는 구버전 단수 필드도 계속 받지만
          // 신버전 클라이언트는 배열만 채운다(둘 다 보내면 중복될 수 있다).
          ...(images?.length ? { images } : {}),
        },
      },
    );

    if (error || !data) {
      // 서버가 답한 오류면 context 가 Response 다. 영어 원문(«Failed to send a request…»)은 보이지 않는다
      const res = (error as { context?: Partial<Response> } | null)?.context;
      const reason = ((await res?.json?.().catch(() => null)) as { error?: string } | null | undefined)?.error;
      overQuota = res?.status === 429 || res?.status === 403;
      if (res?.status === 503) errorKey = 'nl.ai_unavailable';
      // Pro 의 시간 한도는 조금 뒤면 풀리므로 «오늘 다 썼어요»라고 하지 않는다
      else if (overQuota && reason !== 'quota_pro_hourly') errorKey = 'ai.quota_exceeded_title';
      throw new Error(reason ?? 'parse-event failed');
    }

    const { result } = data;
    // v1.4.11 — 사진 여러 장이면 서버가 results 배열을 함께 준다.
    // 구버전 서버(배포 전)는 이 필드가 없으므로 result 하나로 되돌아간다.
    const rawItems = Array.isArray(data.results) && data.results.length > 0
      ? data.results
      : [result];

    /**
     * ISO-8601 문자열(Deno/JSON 직렬화)을 Date 객체로 되돌린다.
     * AI 는 날짜를 문자열로 주지만 ParsedField<Date> 는 실제 Date 를 기대한다.
     */
    const toNlResult = (item: typeof result): NLParseResult => {
      const parsed = { ...item.parsed };
      if (parsed.startAt) {
        const rawStart = parsed.startAt.value as unknown as string;
        parsed.startAt = { value: new Date(rawStart), confidence: parsed.startAt.confidence };
      }
      if (parsed.endAt) {
        const rawEnd = parsed.endAt.value as unknown as string;
        parsed.endAt = { value: new Date(rawEnd), confidence: parsed.endAt.confidence };
      }
      return {
        parsed,
        confidence: item.confidence,
        source: 'ai',
        rawInput: text,
        processingMs: null,
        // «일정을 못 찾음»은 실패가 아니라 답이다 — 화면이 따로 묻는다(다른 사진·직접 입력)
        ...(item.noEventFound && { noEventFound: true }),
      };
    };

    const nlResults = rawItems.map(toNlResult);
    // rawItems 는 최소 1개지만(results 가 비면 [result] 로 떨어진다) tsconfig 의
    // noUncheckedIndexedAccess 가 그걸 모른다 — result 로 한 번 더 받쳐 준다.
    const firstResult = nlResults[0] ?? toNlResult(result);

    return {
      nlResult: firstResult,
      ...(nlResults.length > 1 && { nlResults }),
    };
  } catch {
    return {
      nlResult: {
        parsed: {},
        confidence: 'low',
        source: 'ai',
        rawInput: text,
        processingMs: null,
        error: t(errorKey),
      },
      overQuota,
    };
  }
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Parse natural language text into event fields.
 *
 * @param text - Raw user input (e.g. "내일 오후 3시 카페 미팅")
 * @returns NLParseResult (always returns something; may have empty parsed fields)
 */
/**
 * Multi-event variant of parseNaturalLanguage.
 *
 * Tries the local multi-segment splitter first ("내일 9시 회의, 12시 점심"
 * → 2 events). If the splitter found multiple segments and at least one
 * resolved to high/medium confidence, returns the local list directly —
 * cheap, no API call. Otherwise falls back to the existing single-event
 * Edge Function path so simple Korean inputs still get AI help.
 *
 * Always returns at least one element. Quota / error cases mirror the
 * single-event helper so callers can use either uniformly.
 */
export async function parseNaturalLanguageMulti(text: string): Promise<NLParseResult[]> {
  // v1.2.9 — AI-only 정책. 단, 콤마/세미콜론으로 명시 enumeration 한 경우만
  // 로컬 splitter 로 분할 후 각 segment 를 AI 로 개별 파싱.
  // (multi-event AI parsing 은 follow-up — 현재는 splitter + AI per-segment.)
  const hasMultiSeparator = /[,;]|그리고\s|\sand\s/i.test(text);
  if (hasMultiSeparator) {
    const local = parseMultiple(text);
    if (local.length > 1) {
      // 각 segment 의 rawInput 을 AI 에 다시 보내 정확도 향상.
      const results = await Promise.all(local.map((r) => parseNaturalLanguage(r.rawInput || text)));
      return results;
    }
  }
  // 단일 입력 → AI 로 1회 파싱.
  const single = await parseNaturalLanguage(text);
  return [single];
}

export async function parseNaturalLanguage(
  text: string,
  options?: {
    /**
     * 첨부 사진. v1.4.11 부터 최대 {@link MAX_NL_IMAGES} 장.
     * 여러 장에서 일정이 여럿 나오면 **첫 건만** 돌아온다 —
     * 전부 받으려면 {@link parseNaturalLanguageWithImages} 를 쓸 것.
     */
    images?: AiImageAttachment[];
  },
): Promise<NLParseResult> {
  const results = await parseNaturalLanguageWithImages(text, options?.images);
  // 항상 1건 이상을 주지만(실패도 error 1건) 타입상 빈 배열이 가능해 방어한다.
  return results[0] ?? {
    parsed: {},
    confidence: 'low',
    source: 'ai',
    rawInput: text,
    processingMs: null,
    error: 'AI parsing failed',
  };
}

/**
 * 사진 첨부 파싱의 다중 결과 버전.
 *
 * 사진을 여러 장 보내면 일정도 여러 건 나올 수 있어(예: 시간표 스크린샷)
 * 서버가 `results` 배열을 준다. 이 함수는 그 배열을 그대로 돌려준다.
 * 결과가 1건이면 원소 1개짜리 배열이다 — 호출부는 항상 배열로 다루면 된다.
 *
 * @param text   함께 보낼 지시문(비어 있어도 됨 — 사진만으로도 파싱한다)
 * @param images 첨부 사진 (없으면 텍스트 전용 경로와 동일하게 동작)
 * @returns 최소 1건. 실패 시 confidence='low' + error 가 담긴 1건.
 */
export async function parseNaturalLanguageWithImages(
  text: string,
  images?: AiImageAttachment[],
): Promise<NLParseResult[]> {
  // v1.2.9 — LEAD 결정: 로컬 정규식 파서를 제거하고 모든 입력을 AI 로
  // 통일. 이유: regex 가 "6~9시" 같은 경계 패턴을 자주 놓치고 (시 첫 숫자
  // 누락 → endHour 만 시작점으로 잡힘) title 잔여물도 흘림. AI 통일 시
  // 일관된 품질 + UX. 비용 영향 ~$10/월 (100 사용자 기준) 으로 미미.
  // parseLocally 는 quota 도달 시 graceful fallback 으로만 사용.

  const { nlResult, nlResults, overQuota } = await callEdgeFunction(text, images);

  // 서버 한도에 걸렸고 글만 보냈으면, 글자 규칙으로 읽어 본다(막기보다 덜 정확해도 넣어 주기 — v1.2.9)
  if (overQuota && !images?.length) {
    const local = parseLocally(text);
    if (local.confidence !== 'low') return [local];
  }

  // 서버가 여러 건을 줬으면 전부, 아니면 한 건짜리 배열.
  return nlResults ?? [nlResult];
}
