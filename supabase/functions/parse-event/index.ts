/**
 * parse-event Edge Function
 *
 * 말로 적은 일정(ko/en/ja/zh)이나 사진을 Claude 가 읽어 일정 목록으로 돌려준다.
 * 답은 정해진 모양(구조화 출력)으로만 받는다 — 글에서 JSON 을 골라내지 않는다.
 *
 * Security model:
 *  - ANTHROPIC_API_KEY lives ONLY here (Supabase Secrets), never on the client.
 *  - Every request must carry a valid Supabase JWT (anon or user session token).
 *
 * Called by: src/services/aiService.ts (via supabase.functions.invoke)
 * Daily limit enforcement: done on the client side in aiService.ts.
 *
 * Environment variables required (Supabase Dashboard → Functions → Secrets):
 *  - ANTHROPIC_API_KEY — Claude API key
 *  - SUPABASE_ANON_KEY  — auto-injected by Supabase runtime
 *  - SUPABASE_URL       — auto-injected by Supabase runtime
 */

// Supabase Edge Functions run on Deno. The Anthropic SDK is imported via npm:.
// eslint-disable-next-line @typescript-eslint/no-explicit-any — Deno module resolution
import Anthropic from 'npm:@anthropic-ai/sdk';
import { createClient } from 'npm:@supabase/supabase-js';
import { withCors } from '../_shared/cors.ts';

// ─── Types (inlined to avoid shared package dependency in Deno) ───────────────

interface AiParseRequest {
  /** Korean natural-language text to parse. text-only 사용 시 필수, image
   *  와 함께 보낼 때는 빈 문자열도 허용. */
  text: string;
  /** ISO-8601 datetime for resolving relative dates (e.g. "내일"). */
  contextDatetime: string;
  /** User locale hint (e.g. "ko-KR"). */
  locale: string;
  /**
   * @deprecated v1.4.11 부터 `images` 를 쓴다. 스토어 배포 지연으로 구버전 앱이
   * 한동안 계속 이 필드로 보내므로 **제거하면 안 된다**. 아래에서 images 로 합친다.
   */
  imageBase64?: string;
  /** @deprecated `imageBase64` 와 짝. 기본 'image/jpeg'. */
  imageMediaType?: ParseEventImageMediaType;
  /**
   * 사진 첨부 자연어 등록 (예: 시간표·예약 카톡 캡쳐) 최대 {@link MAX_IMAGES} 장.
   * 있으면 글과 함께 모델에 보내고, 한도는 따로 센다.
   * data URL prefix 없이 raw base64 (jpeg/png/webp/gif).
   * 배열 순서 = 사용자가 고른 순서 = 모델이 보는 순서.
   */
  images?: { base64: string; mediaType: ParseEventImageMediaType }[];
}

/** Anthropic vision 이 받는 이미지 MIME. */
type ParseEventImageMediaType = 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif';

/** 이 외 형식은 모델에 보내기 전에 400 으로 거른다. */
const ALLOWED_IMAGE_TYPES = new Set<string>([
  'image/jpeg', 'image/png', 'image/webp', 'image/gif',
]);

/**
 * 한 요청에 붙일 수 있는 사진 수 (v1.4.11 — LEAD 요청으로 1 → 10).
 * 클라이언트(NLInputBar)도 같은 값으로 선택을 제한하지만 서버가 진짜 관문이다.
 */
const MAX_IMAGES = 10;

/**
 * 한 요청 전체 base64 합계 상한.
 * Vision 은 장당 원본 5MB 가 상한이고 base64 는 약 4/3 로 부푼다.
 * 10장을 실제로 보낼 수 있게 넉넉히 두되 폭주는 막는 값.
 */
const MAX_IMAGES_TOTAL_BASE64_CHARS = 22_000_000;

interface ParsedEventFromAI {
  title: string;
  startAt: string;   // ISO-8601
  endAt: string;     // ISO-8601
  location: string | null;
  allDay: boolean;
  repeatType: 'none' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom_weekly';
  /** v1.2.8 — custom_weekly 일 때만 사용. JS Date.getDay() 호환 (0=일 ~ 6=토). */
  weeklyDays?: number[] | null;
  /** v1.3 — 상대일 일정: 기준일(=오늘)로부터 N일. '도착예상/수령/만료' 류일 때만. */
  offsetDays?: number | null;
  /** v1.3 — 상대일 일정 라벨 ("도착예상" 등). */
  offsetLabel?: string | null;
}

/** 클라이언트가 받는 필드별 파싱 결과. 일정 1건 분량. */
interface AiParsedFields {
  title?:       { value: string;    confidence: 'high' | 'medium' | 'low' };
  startAt?:     { value: string;    confidence: 'high' | 'medium' | 'low' };
  endAt?:       { value: string;    confidence: 'high' | 'medium' | 'low' };
  location?:    { value: string;    confidence: 'high' | 'medium' | 'low' };
  allDay?:      { value: boolean;   confidence: 'high' | 'medium' | 'low' };
  repeatType?:  { value: string;    confidence: 'high' | 'medium' | 'low' };
  weeklyDays?:  { value: number[];  confidence: 'high' | 'medium' | 'low' };
  offsetDays?:  { value: number;    confidence: 'high' | 'medium' | 'low' };
  offsetLabel?: { value: string;    confidence: 'high' | 'medium' | 'low' };
}

/** 일정 1건의 파싱 결과 봉투. */
interface AiParseResultItem {
  parsed: AiParsedFields;
  confidence: 'high' | 'medium' | 'low';
  source: 'ai';
  rawInput: string;
  processingMs: null;
}

interface AiParseResponse {
  /** 항상 채워진다. 구버전 클라이언트는 이것만 읽으므로 **첫 일정**이 들어간다. */
  result: AiParseResultItem;
  /**
   * v1.4.11 — 사진 여러 장에서 뽑은 일정이 2건 이상일 때만 채워진다.
   * 신버전 클라이언트는 이게 있으면 이걸 쓴다(없으면 `result` 하나).
   */
  results?: AiParseResultItem[];
  tokensUsed: number;
}

// ─── Claude 에게 보내는 것 ────────────────────────────────────────────────────

/** 글·사진 모두 이 모델로 읽는다(12-30 LEAD «AI 가 잘 판단 못 하는 부분» — 전에는 글 Haiku 4.5, 사진 Sonnet 4.6) */
const MODEL = 'claude-opus-5-6';
/** MODEL 의 가격(USD / 1M 토큰) — 모델을 바꾸면 함께 고칠 것 */
const PRICE = { input: 4, output: 20 } as const;
/** 한 번에 돌려줄 일정 수 */
const MAX_EVENTS = 30;

/** 답의 모양 — Claude 가 이 모양으로만 답한다. 일정이 없으면 events 가 빈 배열이고 reason 에 까닭 한 줄 */
const nullable = (type: string) => ({ anyOf: [{ type }, { type: 'null' }] });
const ANSWER_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['events', 'reason'],
  properties: {
    events: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['title', 'startAt', 'endAt', 'location', 'allDay', 'repeatType', 'weeklyDays', 'offsetDays', 'offsetLabel'],
        properties: {
          title: { type: 'string' },
          startAt: { type: 'string' },
          endAt: { type: 'string' },
          location: nullable('string'),
          allDay: { type: 'boolean' },
          repeatType: { type: 'string', enum: ['none', 'daily', 'weekly', 'monthly', 'yearly', 'custom_weekly'] },
          weeklyDays: { anyOf: [{ type: 'array', items: { type: 'integer' } }, { type: 'null' }] },
          offsetDays: nullable('integer'),
          offsetLabel: nullable('string'),
        },
      },
    },
    reason: nullable('string'),
  },
} as const;

/** 앱 언어 이름 — reason 을 이 언어로 쓰게 한다 */
const LANGUAGE: Record<string, string> = { ko: '한국어', en: '영어', ja: '일본어', zh: '중국어(간체)' };

/**
 * 오늘부터 3주의 날짜와 요일 표 — «다음 주 토요일» 같은 말을 모델이 셈하지 않고 찾게 한다.
 * @param contextDatetime - 사용자의 지금 시각(시차 포함). 앞 10글자가 사용자의 오늘이다
 */
function dateTable(contextDatetime: string): string {
  const today = new Date(`${contextDatetime.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(today.getTime())) return '';
  const names = ['일', '월', '화', '수', '목', '금', '토'];
  return Array.from({ length: 21 }, (_, i) => {
    const d = new Date(today.getTime() + i * 86_400_000);
    return `${d.toISOString().slice(0, 10)}(${names[d.getUTCDay()]})`;
  }).join(' ');
}

/**
 * 지시문 — 네 언어가 같은 규칙을 쓴다(전에는 한국어에만 자세한 규칙이 있었다).
 * @param contextDatetime - 사용자의 지금 시각(ISO, 시차 포함)
 * @param locale          - 앱 언어(ko/en/ja/zh)
 */
const buildSystemPrompt = (contextDatetime: string, locale: string): string => {
  const language = LANGUAGE[(locale ?? '').slice(0, 2).toLowerCase()] ?? LANGUAGE['ko'];
  return `
커플 캘린더 앱에서 사용자가 말로 적은 글(한국어·영어·일본어·중국어)이나 사진을 읽어 일정 목록으로 바꿉니다.
지금 시각: ${contextDatetime}
날짜표(오늘부터): ${dateTable(contextDatetime)}

[몇 건인가]
- 서로 다른 일정마다 하나씩 넣습니다. "내일 9시 회의, 12시 점심" → 2건(둘 다 내일). 날짜를 한 번만 말했으면 뒤의 일정도 그 날짜입니다.
- 쉼표나 "그리고"가 있어도 한 일정을 설명하는 말이면 1건입니다. "토요일, 강남에서 영화" → 1건.
- 사용자가 조건을 달았으면("신비 이름만", "이번 주 것만") 맞는 것만 넣고 나머지는 버립니다. 사진에 조건이 없으면 모든 사진의 일정을 전부 넣습니다(표·시간표는 칸마다 1건).
- 최대 ${MAX_EVENTS}건. 일정이 하나도 없으면 events 는 빈 배열, reason 에 까닭을 ${language} 한 줄로 씁니다. 있으면 reason 은 null.

[여러 날 이어지는 일정]
- "5일부터 8일까지 여행", "3박 4일 제주", "22~25 본가"처럼 이어지는 것은 날마다 나누지 말고 1건으로 만듭니다: startAt = 첫날, endAt = 마지막 날.
- 시각을 말하지 않았으면 allDay=true. "3박 4일"은 4일, "이틀 동안"은 2일을 차지합니다.
- "매일 7시 운동"처럼 날마다 따로 하는 일은 이어지는 일정이 아니라 repeatType="daily" 입니다.

[날짜와 시각]
- startAt·endAt 은 지금 시각과 같은 시차를 붙인 ISO 8601 입니다(예: 2026-05-28T09:00:00+09:00).
- "다음 주 토요일" = 다음 주(월요일에 시작)의 토요일. "이번 주 토요일"·"토요일" = 다가오는 토요일.
- 달을 말하지 않은 "5일"은 오늘 이후 가장 가까운 5일, 해를 말하지 않은 "1월 5일"도 오늘 이후 가장 가까운 날입니다.
- 오전·오후를 말하지 않았으면 그 일에 어울리는 쪽을 고릅니다: "7시 저녁" → 19시, "3시 카페" → 15시, "9시 출근" → 9시.
- 날짜만 있으면 allDay=true, startAt 은 첫날 00:00:00, endAt 은 마지막 날 23:59:59.
- 시작만 있으면 endAt 은 한 시간 뒤. 날짜 없이 시각만 있으면 오늘(이미 지난 시각이면 내일).
- "9시부터 6시까지"는 같은 날 09:00~18:00, "밤 10시부터 새벽 2시"는 다음 날 02:00 까지. endAt 은 늘 startAt 보다 뒤입니다.

[반복]
- 요일을 여럿 말하면("평일", "월~금", "매주 월수금") repeatType="custom_weekly", weeklyDays = 요일 숫자(0=일 1=월 … 6=토). 그 밖에는 weeklyDays=null.
- "매주 토요일"처럼 요일 하나면 "weekly" 이고 startAt 이 그 요일입니다. "매주"만 있으면 startAt 의 요일로 "weekly".
- 반복이라는 말이 없으면 "none".

[제목]
- 입력에서 날짜·시각·반복 말·장소(location 으로 옮긴 말)·부탁하는 말끝("~할래", "~있어", "~넣어 줘")만 빼고 남은 말은 그대로 둡니다. 입력한 언어 그대로 쓰고 번역하지 않습니다.
- 동사로 끝나면 "~하기"·"~보기"·"~가기" 꼴로 끝냅니다.
- "토요일 저녁 7시 강남에서 영화 보기" → "영화 보기", location="강남"
- "내일 저녁 7시 동창회 끝나고 저녁 약속" → "동창회 끝나고 저녁 약속"
- "주말 운동 갈래" → "운동 가기" · "모레 엄마랑 점심" → "엄마랑 점심"
- 근무 시간을 말하면 "회사".
- 무슨 일인지 알 수 있는 말이 전혀 없으면 일정으로 넣지 않습니다.

[도착·수령·만료·마감]
- "택배 3일 뒤 도착", "여권 발급일로부터 7일 뒤 수령"처럼 며칠 뒤의 도착·수령·만료·마감이면 offsetDays = 며칠, offsetLabel = 그 낱말, allDay=true, 날짜 = 오늘 + 며칠.
- 그 밖에는(예: "3일 뒤 회의") offsetDays 와 offsetLabel 은 null 이고 날짜만 맞춥니다.
`.trim();
};

// ─── JWT verification helper ──────────────────────────────────────────────────

/**
 * Validates the Authorization header and returns the user's JWT payload.
 * Throws if the token is missing or invalid.
 */
async function verifyJwt(req: Request): Promise<string> {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) {
    throw new Error('Missing or malformed Authorization header');
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY') ?? '';

  // Use Supabase client to verify the JWT by calling getUser()
  const jwt = authHeader.slice(7);
  const supabase = createClient(supabaseUrl, supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${jwt}` } },
  });

  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) throw new Error(`Invalid JWT: ${error?.message ?? 'no user'}`);
  return user.id;
}

// ─── Main handler ─────────────────────────────────────────────────────────────

Deno.serve(withCors(async (req: Request): Promise<Response> => {
  // Only accept POST
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    // 1. Verify caller is an authenticated Supabase user
    const userId = await verifyJwt(req);

    // 2. Parse request body
    const body: AiParseRequest = await req.json();
    const { text, contextDatetime, locale, imageBase64, imageMediaType } = body;

    /**
     * 신·구 클라이언트를 하나의 배열로 합친다.
     * 구버전 앱은 `imageBase64`(단수), v1.4.11+ 는 `images`(배열)를 보낸다.
     * 둘 다 오면 배열을 정답으로 삼아 사진이 중복되지 않게 한다.
     */
    const images: { base64: string; mediaType: ParseEventImageMediaType }[] =
      Array.isArray(body.images) ? body.images
      : (typeof imageBase64 === 'string' && imageBase64.length > 0)
        ? [{ base64: imageBase64, mediaType: imageMediaType ?? 'image/jpeg' }]
        : [];

    /**
     * 🔴 선언된 mediaType 을 **실제 바이트로 교정**한다.
     * iOS ImagePicker 가 quality 옵션으로 JPEG 재인코딩하면서 uri 확장자는
     * .png 를 남기는 경우가 있어, 그대로 보내면 Anthropic 이 400 으로 거부한다
     * (2026-09-08 LEAD 보고의 실제 원인 — 앱엔 non-2xx 로만 보였다).
     * 서버가 바로잡으면 **이미 나간 구버전 앱까지 즉시 살아난다.**
     */
    // @ts-ignore — Deno import map resolves '../_shared/imageType.ts' at deploy time.
    const { resolveImageMediaType } = await import('../_shared/imageType.ts');
    for (const img of images) {
      if (typeof img?.base64 === 'string') {
        img.mediaType = resolveImageMediaType(img.base64, img.mediaType) as ParseEventImageMediaType;
      }
    }

    const hasImage = images.length > 0;
    if (!hasImage && !text?.trim()) {
      return new Response(JSON.stringify({ error: 'text or images is required' }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (images.length > MAX_IMAGES) {
      return new Response(JSON.stringify({ error: 'too_many_images', max: MAX_IMAGES }), {
        status: 400,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    for (const img of images) {
      if (typeof img?.base64 !== 'string' || img.base64.length === 0) {
        return new Response(JSON.stringify({ error: 'invalid_image' }), {
          status: 400, headers: { 'Content-Type': 'application/json' },
        });
      }
      if (!ALLOWED_IMAGE_TYPES.has(img.mediaType)) {
        return new Response(JSON.stringify({ error: 'unsupported_image_type' }), {
          status: 400, headers: { 'Content-Type': 'application/json' },
        });
      }
    }
    // 장당 상한만 두면 10장이 합쳐져 Edge 메모리와 요청 크기를 터뜨린다.
    const totalBase64 = images.reduce((sum, i) => sum + i.base64.length, 0);
    if (totalBase64 > MAX_IMAGES_TOTAL_BASE64_CHARS) {
      return new Response(JSON.stringify({ error: 'images_too_large' }), {
        status: 400, headers: { 'Content-Type': 'application/json' },
      });
    }

    // 2.5. Server-side quota gate. text → parse-event (Free 5/day,
    // Pro 60/hour). image → parse-event-vision (Free 2/day, Pro 20/hour) —
    // 사진은 읽는 양이 많아 비용이 커서 별도 한도.
    const functionName = hasImage ? 'parse-event-vision' : 'parse-event';
    const adminClient = createClient(
      Deno.env.get('SUPABASE_URL') ?? '',
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    );
    // eslint-disable-next-line @typescript-eslint/ban-ts-comment
    // @ts-ignore — Deno import map resolves '../_shared/quota.ts' at deploy time.
    const { enforceQuota } = await import('../_shared/quota.ts');
    const quota = await enforceQuota({
      adminClient,
      userId,
      functionName,
    });
    if (!quota.allowed) {
      return new Response(JSON.stringify({ error: quota.reason, plan: quota.plan }), {
        status: quota.reason === 'pro_required' ? 403 : 429,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    // 3. Claude 부르기
    const client = new Anthropic();
    // 블록 순서는 image… → text. 모델이 지시를 읽기 전에 그림을 보게 하는 쪽이 낫다.
    // 클라이언트가 data URI 째로 보내는 경우가 있어 접두사를 벗겨 낸다.
    const userContent = hasImage
      ? [
          ...images.map((img) => ({
            type:   'image',
            source: {
              type:       'base64',
              media_type: img.mediaType,
              data:       img.base64.replace(/^data:[^;]+;base64,/, ''),
            },
          })),
          // text 가 비어있어도 모델에게 "이미지에서 일정 추출" 가이드 줌.
          // 여러 장이면 사진별로 나눠 읽으라고 명시한다 — 안 그러면 첫 장만 보고 끝낸다.
          {
            type: 'text',
            // 🔴 사용자 지시는 그대로 넘기되 **조건으로 읽히도록** 감싼다.
            //    그냥 넘기면 시스템 프롬프트의 "전부 넣는다"에 묻혀
            //    "신비 이름만" 같은 필터가 무시된다(2026-09-08 실제 사고).
            text: text?.trim()
              ? `사용자 요청: "${text.trim()}"\n위 요청에 조건이 있으면 그 조건에 맞는 일정만 넣어라.`
              : (images.length > 1
                ? `첨부한 사진 ${images.length}장 전부에서 일정 정보를 추출해줘.`
                : '이 이미지에 있는 일정 정보를 모두 추출해줘.'),
          },
        ]
      : text;
    const message = await client.beta.messages.create({
      model: MODEL,
      // 생각하는 토큰도 이 안에 든다. 실제로 쓴 만큼만 과금되므로 잘리지 않게 넉넉히 준다
      // (2026-09-08 — 시간표 3장에서 답이 중간에 잘려 전부 실패했다).
      max_tokens: hasImage ? 16000 : 6000,
      // 사용자가 기다리는 화면이라 가볍게 생각하게 한다
      output_config: { effort: 'low', format: { type: 'json_schema', schema: ANSWER_SCHEMA } },
      // 안전 장치가 잘못 막으면 같은 요청을 다른 모델이 이어받는다
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: buildSystemPrompt(contextDatetime ?? new Date().toISOString(), locale ?? 'ko'),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any — Anthropic SDK union
      messages: [{ role: 'user', content: userContent as any }],
    });

    // 3.5. 사용량 기록 — 🔴 AI 호출 **직후**에 한다(2026-10-13).
    //   예전엔 응답 해석이 끝난 뒤에 기록해서, noEventFound 조기 반환·JSON 해석 실패 경로는
    //   호출 비용을 내고도 행이 안 남았다 → enforceQuota(행 수로 셈)가 그 호출을 세지 못했다.
    //   supabase-js insert 는 실패해도 throw 하지 않고 { error } 를 돌려주므로 error 를 직접 확인한다.
    //   userId·adminClient 는 위(1·2.5단계)에서 이미 검증·생성한 것을 그대로 쓴다.
    const inputTokens = message.usage?.input_tokens ?? 0;
    const outputTokens = message.usage?.output_tokens ?? 0;
    const tokensUsed = inputTokens + outputTokens;
    {
      const { error: metricsError } = await adminClient.from('usage_metrics').insert({
        user_id:       userId,
        function_name: functionName,
        model:         message.model,
        input_tokens:  inputTokens,
        output_tokens: outputTokens,
        cost_usd:      (inputTokens * PRICE.input + outputTokens * PRICE.output) / 1_000_000,
      });
      if (metricsError) console.error('[parse-event] usage_metrics insert failed:', metricsError.message);
    }

    // 4. 답 읽기 — 끝까지 쓴 답만 믿는다(거절·잘림·모양 어긋남은 실패로 돌린다)
    if (message.stop_reason !== 'end_turn') throw new Error(`Claude stopped: ${message.stop_reason}`);
    // 생각 블록이 앞에 올 수 있어 마지막 글 블록을 읽는다
    const answerText = message.content.reduce<string>((last, block) => (block.type === 'text' ? block.text : last), '');
    const answer = JSON.parse(answerText) as { events: ParsedEventFromAI[]; reason: string | null };
    const aiEvents = answer.events.slice(0, MAX_EVENTS);

    // 일정을 못 찾음 — 앱이 «다른 사진 · 직접 입력»을 묻는다
    if (aiEvents.length === 0) {
      return new Response(JSON.stringify({
        result: {
          parsed:    {},
          confidence: 'low',
          source:    'ai',
          rawInput:  text || '(image only)',
          processingMs: null,
          noEventFound: true,
          error:     answer.reason || '일정 정보를 찾지 못했어요. 다시 시도하거나 직접 입력해주세요.',
        },
        tokensUsed,
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    // Map AI result to NLParseResult shape (dates stay as ISO strings here;
    //    the client converts them to Date objects when needed)

    // v1.2.9 — response-side 가드:
    //  (1) title 40자 초과면 잘라냄.
    //  (2) endAt <= startAt 이면 +12h(9시~6시), 그래도 앞이면 +24h(밤 10시~새벽 2시). 하루 종일이면 마지막 날 끝으로.
    //  (3) ISO offset 누락 시 contextDatetime 의 offset 으로 보강.
    const nowIsoForOffset = contextDatetime ?? new Date().toISOString();
    const offsetMatch = nowIsoForOffset.match(/(Z|[+-]\d{2}:?\d{2})$/);
    const tzOffset = offsetMatch ? offsetMatch[1] : '+09:00';
    const ensureOffset = (iso?: string | null): string | undefined => {
      if (!iso || typeof iso !== 'string') return undefined;
      if (/(Z|[+-]\d{2}:?\d{2})$/.test(iso)) return iso;
      return iso + (tzOffset === 'Z' ? 'Z' : tzOffset);
    };

    /**
     * 모델이 준 일정 객체 하나를 클라이언트 스키마(`parsed`)로 정규화한다.
     * v1.4.11 에 사진 다중 첨부를 넣으면서 함수로 뺐다 — 같은 가드를 일정마다
     * 똑같이 적용해야 하기 때문이다(예전엔 인라인이라 1건에만 적용됐다).
     */
    const buildParsed = (ev: ParsedEventFromAI): AiParseResponse['result']['parsed'] => {
      const titleNormalized = typeof ev.title === 'string'
        ? (ev.title.trim().length > 40 ? ev.title.trim().slice(0, 40) + '…' : ev.title.trim())
        : ev.title;

      // v1.2.9 — 모델이 단순 "매주" 를 custom_weekly + 빈 weeklyDays 로 반환하던 회귀
      // (캘린더 occurrence 0 → 미노출). 비어 있으면 'weekly' 로 강등한다.
      const weeklyDaysValid = Array.isArray(ev.weeklyDays)
        ? ev.weeklyDays.filter((n: unknown) => typeof n === 'number' && n >= 0 && n <= 6)
        : [];
      let repeatType = ev.repeatType;
      let weeklyDays = ev.weeklyDays;
      if (repeatType === 'custom_weekly' && weeklyDaysValid.length === 0) {
        repeatType = 'weekly';
        // 타입이 number[] | undefined 라 null 대신 undefined — 의미는 같다(필드 없음).
        weeklyDays = undefined;
      }

      const startNormalized = ensureOffset(ev.startAt);
      let endNormalized = ensureOffset(ev.endAt);
      if (ev.allDay && startNormalized) {
        // 하루 종일은 날짜만 뜻이 있다 — 끝이 비었거나 앞이면 첫날 하루짜리로 본다
        const lastDay = endNormalized && endNormalized.slice(0, 10) > startNormalized.slice(0, 10) ? endNormalized : startNormalized;
        endNormalized = ensureOffset(`${lastDay.slice(0, 10)}T23:59:59`);
      } else if (startNormalized && endNormalized) {
        const s = new Date(startNormalized).getTime();
        const e = new Date(endNormalized).getTime();
        if (Number.isFinite(s) && Number.isFinite(e) && e <= s) {
          const halfDay = 12 * 60 * 60 * 1000;
          endNormalized = new Date(e + (e + halfDay > s ? halfDay : 2 * halfDay)).toISOString();
        }
      }

      return {
        ...(titleNormalized && {
          title: { value: titleNormalized, confidence: 'high' as const },
        }),
        ...(startNormalized && {
          startAt: { value: startNormalized, confidence: 'high' as const },
        }),
        ...(endNormalized && {
          endAt: { value: endNormalized, confidence: 'high' as const },
        }),
        ...(ev.location && {
          location: { value: ev.location, confidence: 'high' as const },
        }),
        allDay: { value: ev.allDay ?? false, confidence: 'high' as const },
        ...(repeatType && repeatType !== 'none' && {
          repeatType: { value: repeatType, confidence: 'high' as const },
        }),
        // v1.2.8 — custom_weekly 일 때만 weeklyDays 전달. 0~6 정수 배열.
        ...(repeatType === 'custom_weekly' && Array.isArray(weeklyDays) && weeklyDays.length > 0 && {
          weeklyDays: {
            value: weeklyDays
              .filter((n: unknown) => typeof n === 'number' && n >= 0 && n <= 6)
              .map((n: number) => Math.floor(n)),
            confidence: 'high' as const,
          },
        }),
        // v1.3 — 상대일 일정 메타 (도착예상/수령/만료 류). 0 이상 정수 + 라벨일 때만.
        ...(typeof ev.offsetDays === 'number' && ev.offsetDays >= 0 && {
          offsetDays: { value: Math.floor(ev.offsetDays), confidence: 'high' as const },
        }),
        ...(typeof ev.offsetLabel === 'string' && ev.offsetLabel.trim().length > 0 && {
          offsetLabel: { value: ev.offsetLabel.trim(), confidence: 'high' as const },
        }),
      };
    };

    const parsedList = aiEvents.map(buildParsed);

    const response: AiParseResponse = {
      result: {
        // 구버전 클라이언트는 `result` 만 읽는다 — 첫 일정을 그대로 넣어 호환을 지킨다.
        parsed: parsedList[0] ?? {},
        confidence: 'high',   // AI result is always treated as high (or medium by caller)
        source: 'ai',
        rawInput: text,
        processingMs: null,
      },
      // v1.4.11 — 사진 여러 장에서 뽑은 일정 전부. 신버전 클라이언트가 이걸 쓴다.
      ...(parsedList.length > 1 && {
        results: parsedList.map((parsed) => ({
          parsed,
          confidence: 'high' as const,
          source: 'ai' as const,
          rawInput: text,
          processingMs: null,
        })),
      }),
      tokensUsed,
    };

    return new Response(JSON.stringify(response), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });

  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[parse-event] Error:', message);

    // 크레딧 소진(결제) → LEAD 이메일 알림 + 사용자에게 명확 안내(503).
    // adminClient 는 try 스코프라 여기서 새로 생성 (알림 1회용).
    // @ts-ignore — Deno import map 은 deploy 시 해석.
    const { isCreditError, alertCreditExhausted } = await import('../_shared/aiHealth.ts');
    if (isCreditError(err)) {
      const alertClient = createClient(
        Deno.env.get('SUPABASE_URL') ?? '',
        Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
        { auth: { autoRefreshToken: false, persistSession: false } },
      );
      await alertCreditExhausted(alertClient, { fn: 'parse-event' });
      return new Response(JSON.stringify({ error: 'ai_unavailable' }), {
        status: 503,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
}));
