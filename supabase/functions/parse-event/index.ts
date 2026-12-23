/**
 * parse-event Edge Function
 *
 * Receives a Korean natural-language event description, calls Claude Haiku,
 * and returns a structured NLParseResult.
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
   * 있으면 Vision 지원 모델(Sonnet)로 multimodal 호출 + 비용 분리 quota.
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
  weeklyDays?: number[];
  /** v1.3 — 상대일 일정: 기준일(=오늘)로부터 N일. '도착예상/수령/만료' 류일 때만. */
  offsetDays?: number;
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

// ─── Claude Haiku system prompt ───────────────────────────────────────────────

/**
 * Per-locale system prompt. Claude is multilingual, but a locale-tuned
 * prompt produces noticeably more accurate output than a generic English
 * prompt with mixed-language input. We default to Korean (the main
 * audience) and fall through to English for any unknown locale code.
 */
/**
 * 시스템 프롬프트 조립.
 *
 * @param contextDatetime 상대 날짜("내일") 해석 기준 시각
 * @param locale          ko/en/ja/zh
 * @param imageCount      첨부된 사진 수. **사진이 있을 때만** 응답 형식을
 *                        배열(`{"events":[...]}`)로 바꾸는 지시를 덧붙인다.
 *                        사진 한 장(시간표)에도 일정이 여럿일 수 있다(12-23 — 전에는 첫 건만 나왔다).
 *                        글만 보내면 기존 단일 형식 그대로.
 */
const buildSystemPrompt = (
  contextDatetime: string,
  locale: string,
  imageCount = 0,
): string => {
  const base = buildBaseSystemPrompt(contextDatetime, locale);
  if (imageCount < 1) return base;
  return `${base}\n\n${buildMultiImageSuffix(locale, imageCount)}`;
};

/**
 * 사진이 있을 때만 붙는 지시.
 * 단일 형식을 그대로 두고 "배열로 감싸라"만 덧붙이므로, 위 본문의 title/시각/
 * 반복 규칙은 그대로 적용된다.
 */
const buildMultiImageSuffix = (locale: string, imageCount: number): string => {
  const lang = (locale ?? '').slice(0, 2).toLowerCase();
  if (lang === 'en') {
    return `
⚠ ${imageCount} images are attached. Instead of the single-object format above, return:
{"events":[{ ...same object as above... }, ...]}
- 🔴 **The user's own constraint wins.** If the user message says "only …",
  names a person, or names a type, include ONLY the matching events and DROP
  the rest. If only 3 match, return 3.
- ONLY when there is no such constraint, include every event across all images.
  One object per event.
- If one image holds several events (e.g. a timetable), emit one object per event.
- Skip images with no event; do not emit placeholders.
- If NO image contains any event, return {"noEventFound":true,"reason":"..."} instead.
- Cap at 30 objects.
Return ONLY valid JSON.`.trim();
  }
  if (lang === 'ja') {
    return `
⚠ 画像が ${imageCount} 枚添付されています。上の単一形式ではなく次の形式で返してください:
{"events":[{ ...上と同じオブジェクト... }, ...]}
- 🔴 **ユーザーの指定が最優先。**「〜だけ」「特定の名前・人・種類」が書かれていれば、
  **該当するものだけ** を含め、残りは **捨てる**。該当が 3 件なら 3 件だけ返す。
- 指定が **無い場合のみ** すべての画像の予定をすべて含める。予定 1 件につき 1 オブジェクト。
- 1 枚に複数の予定（時間割など）があれば、それぞれ別オブジェクトにする。
- 予定が無い画像は飛ばす。
- どの画像にも予定が無ければ {"noEventFound":true,"reason":"..."} を返す。
- 最大 30 件。
必ず JSON のみ。`.trim();
  }
  if (lang === 'zh') {
    return `
⚠ 已附上 ${imageCount} 张图片。请不要用上面的单个对象格式，改用:
{"events":[{ ...与上面相同的对象... }, ...]}
- 🔴 **用户的限定条件优先。** 若用户消息中有"只要…""某个名字/人/类型"，
  则**只包含符合条件的**，其余**全部丢弃**。符合的只有 3 条就只返回 3 条。
- **仅当没有该条件时**，才包含所有图片中的每一个日程，每个日程一个对象。
- 若一张图含多个日程（如课程表），每个日程单独一个对象。
- 没有日程的图片跳过。
- 若所有图片都没有日程，返回 {"noEventFound":true,"reason":"..."}。
- 最多 30 个。
只返回有效 JSON。`.trim();
  }
  return `
⚠ 사진이 ${imageCount}장 첨부됐다. 위의 단일 객체 형식 대신 **다음 형식**으로 반환하라:
{"events":[{ ...위와 동일한 객체... }, ...]}
- 🔴 **사용자가 조건을 달았으면 그 조건이 최우선이다.** 사용자 메시지에
  "…만", "…인 것만", 특정 이름·사람·유형이 적혀 있으면 **그 조건에 맞는 것만**
  넣고 나머지는 **버린다**. 조건에 맞는 게 3건뿐이면 3건만 반환한다.
  예: "신비 이름으로된 일정만 등록해줘" → 표에서 **신비** 칸만 골라 넣는다.
      다른 사람(지연·재민·한비 등)의 칸은 절대 넣지 않는다.
- 조건이 **없을 때만** 모든 사진에서 찾은 일정을 전부 넣는다. 일정 1건당 객체 1개.
- 한 장에 일정이 여러 개면(예: 시간표) 각각 별도 객체로 만든다.
- 일정이 없는 사진은 그냥 건너뛴다. 빈 객체를 넣지 말 것.
- 어느 사진에도 일정이 없으면 {"noEventFound":true,"reason":"..."} 를 반환한다.
- 최대 30개까지.
반드시 valid JSON만 반환하세요.`.trim();
};

/**
 * 잘린 JSON 에서 **완성된 일정 객체만** 건져 낸다.
 *
 * 모델이 `{"events":[{...},{...},{...` 처럼 중간에서 끊기면 `JSON.parse` 는
 * 통째로 실패한다. 하지만 앞쪽 객체들은 멀쩡하므로 그것만이라도 살린다 —
 * 30건 중 25건이 등록되는 편이 0건보다 낫다(2026-09-08 사고).
 *
 * 중괄호 균형을 세면서 최상위 배열 원소를 하나씩 떼어 파싱한다.
 * 문자열 안의 중괄호와 이스케이프를 건너뛰므로 제목에 `{` 가 있어도 안전하다.
 *
 * @param text 모델 원문(잘렸을 수 있다)
 * @returns 파싱에 성공한 일정 객체들. 하나도 없으면 빈 배열.
 */
function salvageEvents(text: string): ParsedEventFromAI[] {
  const arrStart = text.indexOf('"events"');
  if (arrStart === -1) return [];
  const bracket = text.indexOf('[', arrStart);
  if (bracket === -1) return [];

  const out: ParsedEventFromAI[] = [];
  let depth = 0;
  let objStart = -1;
  let inString = false;
  let escaped = false;

  for (let i = bracket + 1; i < text.length; i++) {
    const ch = text[i];

    if (escaped) { escaped = false; continue; }
    if (ch === '\\') { escaped = true; continue; }
    if (ch === '"') { inString = !inString; continue; }
    if (inString) continue;

    if (ch === '{') {
      if (depth === 0) objStart = i;
      depth++;
    } else if (ch === '}') {
      depth--;
      if (depth === 0 && objStart !== -1) {
        try {
          out.push(JSON.parse(text.slice(objStart, i + 1)));
        } catch {
          // 이 객체는 포기하고 다음으로 — 여기서 멈추면 뒤 것도 다 잃는다.
        }
        objStart = -1;
      }
    } else if (ch === ']' && depth === 0) {
      break; // 배열이 정상 종료됐다
    }
  }
  return out;
}

const buildBaseSystemPrompt = (contextDatetime: string, locale: string): string => {
  const lang = (locale ?? '').slice(0, 2).toLowerCase();

  // v1.2.8 — repeatType 에 'custom_weekly' 추가 + weeklyDays 필드.
  // 다중 요일 반복 ("월~금", "평일", "주 5일", "매주 월수금" 등) 처리.
  // weeklyDays = JS Date.getDay() 호환 (0=일, 1=월, 2=화, 3=수, 4=목, 5=금, 6=토).
  if (lang === 'en') {
    return `
You parse natural-language event text into JSON.
Current time: ${contextDatetime}

Return format (one valid JSON line, no extra text):
{"title":"string","startAt":"ISO8601","endAt":"ISO8601","location":null,"allDay":false,"repeatType":"none","weeklyDays":null}

repeatType ∈ "none" | "daily" | "weekly" | "monthly" | "yearly" | "custom_weekly"
- "custom_weekly": multiple specific weekdays (e.g., "weekdays", "Mon-Fri", "Mon/Wed/Fri")
  When custom_weekly, set weeklyDays = array of day numbers (0=Sun, 1=Mon, ..., 6=Sat).
  Example "weekdays 9am-6pm" → repeatType="custom_weekly", weeklyDays=[1,2,3,4,5]
  Example "every Mon/Wed/Fri" → repeatType="custom_weekly", weeklyDays=[1,3,5]
- "weekly": every week on the SAME single weekday as startAt
- Otherwise weeklyDays must be null.

allDay: true when a date is given but no time
If start/end are ambiguous, pick the nearest future moment.
Return ONLY valid JSON. No explanation.
`.trim();
  }

  if (lang === 'ja') {
    return `
あなたは日本語の予定テキストを JSON に変換するパーサーです。
現在時刻: ${contextDatetime}

返答形式 (必ず有効な JSON 1 行のみ):
{"title":"string","startAt":"ISO8601","endAt":"ISO8601","location":null,"allDay":false,"repeatType":"none","weeklyDays":null}

repeatType: "none" | "daily" | "weekly" | "monthly" | "yearly" | "custom_weekly"
- "custom_weekly": 複数の曜日 (例: "平日"、"月〜金"、"月水金")
  weeklyDays = 曜日番号配列 (0=日, 1=月, ..., 6=土)
  例 "平日 9時〜18時" → repeatType="custom_weekly", weeklyDays=[1,2,3,4,5]
- それ以外は weeklyDays = null

allDay: 日付はあるが時刻が明示されていない場合 true
不明確な場合は現在時刻基準で最も近い未来の時点を推定。
必ず JSON のみを返してください。説明不要。
`.trim();
  }

  if (lang === 'zh') {
    return `
你是一个将中文日程文本转换为 JSON 的解析器。
当前时间: ${contextDatetime}

返回格式 (必须是一行有效的 JSON):
{"title":"string","startAt":"ISO8601","endAt":"ISO8601","location":null,"allDay":false,"repeatType":"none","weeklyDays":null}

repeatType 取值: "none" | "daily" | "weekly" | "monthly" | "yearly" | "custom_weekly"
- "custom_weekly": 多个特定星期 (例如 "工作日"、"周一到周五"、"每周一三五")
  weeklyDays = 星期数组 (0=周日, 1=周一, ..., 6=周六)
  例 "工作日 9点到18点" → repeatType="custom_weekly", weeklyDays=[1,2,3,4,5]
- 其他情况 weeklyDays = null

allDay: 有日期但未指定时间时为 true
若开始/结束不明确,推定为当前时间之后最接近的未来时刻。
仅返回 JSON,不要任何解释。
`.trim();
  }

  // Default: Korean (primary audience)
  return `
당신은 한국어 일정 텍스트 또는 이미지를 JSON으로 변환하는 파서입니다.
현재 시각: ${contextDatetime}

[일정 정보가 명확한 경우] 반환 형식 (valid JSON 한 줄):
{"title":"string","startAt":"ISO8601","endAt":"ISO8601","location":null,"allDay":false,"repeatType":"none","weeklyDays":null,"offsetDays":null,"offsetLabel":null}

[이미지에서 일정 정보를 찾을 수 없거나 너무 모호한 경우]:
{"noEventFound":true,"reason":"한 줄짜리 한국어 설명"}

repeatType 가능 값: "none" | "daily" | "weekly" | "monthly" | "yearly" | "custom_weekly"
- "weekly": **단순 "매주"** (요일 명시 없음). startAt 요일에 매주 반복.
  예 "매주 회의" / "회사 6~9시 매주" → repeatType="weekly", weeklyDays=null
- "custom_weekly": **여러 요일 명시** ("평일", "주 5일", "월~금", "매주 월수금")
  weeklyDays = 요일 숫자 배열 (0=일, 1=월, 2=화, 3=수, 4=목, 5=금, 6=토)
  ⚠ custom_weekly 를 쓸 거면 weeklyDays 가 **반드시 1개 이상** 있어야 한다.
    "매주" 만 있고 요일 명시 없으면 절대 custom_weekly 쓰지 말고 "weekly" 사용.
  예 "평일 9시부터 오후 6시까지" → repeatType="custom_weekly", weeklyDays=[1,2,3,4,5]
  예 "매주 월수금 운동" → repeatType="custom_weekly", weeklyDays=[1,3,5]
- 그 외 weeklyDays 는 null.

allDay: 날짜는 있으나 시간이 명시되지 않으면 true
startAt/endAt이 불분명하면 현재 시각 기준 가장 가까운 미래 시점으로 추정.
이미지에 일정 관련 텍스트가 전혀 없거나 단순 사진 (풍경, 셀카 등) 이면
noEventFound=true 로 반환.

⚠ title 규칙 (반드시 준수):
- 입력에서 **날짜·시각·반복 말·장소(location 으로 옮긴 말)·말끝("~할래", "~갈래", "~있어", "~해")만 빼고, 남은 말은 그대로** 둔다.
  남은 낱말을 빼거나 하나만 골라 줄이지 말 것. 사용자 입력 전체 문장을 그대로 넣지도 말 것.
- 동사로 끝나면 "~하기"·"~보기"·"~가기" 꼴로 끝낸다.
- 예: "토요일 저녁 7시 강남에서 영화 보기" → title="영화 보기", location="강남" (X "영화")
- 예: "내일 저녁 7시 동창회 끝나고 저녁 약속" → title="동창회 끝나고 저녁 약속" (X "동창회")
- 예: "주말 운동 갈래" → title="운동 가기"
- 예: "모레 엄마랑 점심" → title="엄마랑 점심"
- 예: "내일 오후 3시 카페에서 미팅" → title="미팅", location="카페"
- 근무 시간을 말하면 title="회사": "9시부터 6시까지 회사 다녀" → "회사" · "난 직장인이라 9-6시 일해" → "회사"
- 할 일을 나타내는 말이 도저히 안 보이면 noEventFound=true 로 반환.

⚠ startAt/endAt 규칙:
- ISO 8601 **with offset** (예: "2026-05-28T09:00:00+09:00").
- 현재 시각의 offset 을 그대로 사용.
- "9-6시" / "9시부터 6시까지" 는 같은 날 오전 9시 ~ 오후 6시 (퇴근). endAt 이 startAt 보다 빠르면 안 됨.

⚠ 상대일 일정 (offsetDays/offsetLabel) — '도착예상·수령·만료·마감' 류 의미일 때만:
- "택배 3일 뒤 도착(예상)", "주문 며칠 뒤 도착", "발급일로부터 N일 뒤 수령/만료" 처럼
  '며칠 뒤 + (도착/수령/만료/마감/예정)' 이면:
    offsetDays = N (숫자), offsetLabel = 성격 단어("도착예상"/"수령"/"만료"/"마감"),
    allDay=true, startAt/endAt = 현재 시각 + N일 (그 날 00:00 ~ 23:59).
- 그 외 일반 약속·회의·할 일은 offsetDays=null, offsetLabel=null.
  예 "3일 후 회의" → offsetDays=null (일반 일정).
  예 "택배 시켰어 3일 뒤 도착예상" → title="택배 도착", offsetDays=3, offsetLabel="도착예상", allDay=true.
  예 "여권 발급일로부터 7일 뒤 수령" → title="여권 수령", offsetDays=7, offsetLabel="수령", allDay=true.

반드시 valid JSON만 반환하세요. 설명 없음.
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
    // Sonnet vision 비용이 ~10× 높아 별도 한도.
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

    // 3. Call Claude. Vision (이미지 첨부) 면 Sonnet, text-only 면 Haiku.
    //    Sonnet 만 multimodal 지원 + Haiku 보다 비싸므로 image 있을 때만.
    const client = new Anthropic();
    const model = hasImage ? 'claude-sonnet-4-6' : 'claude-haiku-4-5-20251001';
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
    const message = await client.messages.create({
      model,
      /**
       * 🔴 부족하면 JSON 이 중간에 잘려 **파싱이 통째로 실패**한다.
       * 2026-09-08 실제 사고: 시간표 3장 → 일정이 많이 나왔는데 장당 400 으로
       * 잡아 두어 응답이 끊겼고, 사용자에겐 non-2xx 로만 보였다.
       *
       * 일정 1건이 JSON 으로 약 200~250 토큰이고 시간표 한 장에 20건이 넘게
       * 들어 있을 수 있다. **출력 토큰은 실제 생성분만 과금**되므로 상한을
       * 크게 잡아도 평소 비용은 늘지 않는다 — 넉넉히 준다.
       */
      max_tokens: hasImage
        ? Math.min(16000, Math.max(4000, images.length * 2000))
        : 500, // 150 이면 제목·장소가 길 때 JSON 이 잘렸다(일정 한 건 200~250 토큰)
      system: buildSystemPrompt(
        contextDatetime ?? new Date().toISOString(),
        locale ?? 'ko',
        images.length,
      ),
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
      // 모델별 가격 (USD / 1M tokens). Haiku 4.5: 0.80/4.00. Sonnet 4.6: 3.00/15.00.
      const INPUT_COST  = (hasImage ? 3.00 : 0.80) / 1_000_000;
      const OUTPUT_COST = (hasImage ? 15.00 : 4.00) / 1_000_000;
      const { error: metricsError } = await adminClient.from('usage_metrics').insert({
        user_id:       userId,
        function_name: functionName,
        model:         hasImage ? 'claude-sonnet-4-6' : 'claude-haiku-4-5',
        input_tokens:  inputTokens,
        output_tokens: outputTokens,
        cost_usd:      inputTokens * INPUT_COST + outputTokens * OUTPUT_COST,
      });
      if (metricsError) console.error('[parse-event] usage_metrics insert failed:', metricsError.message);
    }

    // 4. Extract JSON from response
    const rawContent = message.content[0];
    if (rawContent.type !== 'text') {
      throw new Error('Unexpected response type from Claude');
    }

    // 응답이 max_tokens 에서 끊겼는지 먼저 본다 — 아래 부분 복구의 근거가 된다.
    const truncated = message.stop_reason === 'max_tokens';
    if (truncated) {
      console.warn(`[parse-event] 응답이 max_tokens 에서 끊겼다 (images=${images.length})`);
    }

    // Parse AI JSON — extract only the first {...} block in case of extra text
    const jsonMatch = rawContent.text.match(/\{[\s\S]*\}/);
    if (!jsonMatch) throw new Error('Claude returned no valid JSON');

    let rawParsed: (ParsedEventFromAI & { noEventFound?: boolean; reason?: string })
      & { events?: ParsedEventFromAI[] };
    try {
      rawParsed = JSON.parse(jsonMatch[0]);
    } catch (parseErr) {
      /**
       * 🔑 잘린 JSON 이라도 **완성된 일정 객체는 건진다.**
       * 30건 중 25건이라도 등록되는 편이, 전부 실패해 사용자가 아무것도 못
       * 얻는 것보다 낫다(2026-09-08 사고의 실제 피해가 후자였다).
       */
      const salvaged = salvageEvents(rawContent.text);
      if (salvaged.length === 0) throw parseErr;
      console.warn(`[parse-event] JSON 이 잘려 부분 복구: ${salvaged.length}건`);
      rawParsed = { events: salvaged } as typeof rawParsed;
    }

    /**
     * 사진이 있으면 모델이 `{"events":[...]}` 로 답한다(위 프롬프트 접미사).
     * 그 외에는 단일 객체 그대로다. 아래 로직이 둘 다 다루도록 **항상 배열로** 만든다.
     * ⚠️ noEventFound 응답에는 events 가 없으므로 그 분기가 먼저다.
     */
    const aiEvents: ParsedEventFromAI[] =
      Array.isArray(rawParsed.events) && rawParsed.events.length > 0
        ? rawParsed.events.slice(0, 30)
        : [rawParsed];

    // 기존 코드가 참조하는 이름 유지 — 단건 경로의 동작을 그대로 두기 위해서다.
    const aiParsed = rawParsed;

    // Build-101 — AI 가 이미지에서 일정 정보 못 찾으면 noEventFound=true 반환.
    // 클라가 사용자에게 "다시 시도 또는 직접 입력" prompt 띄움.
    if (aiParsed.noEventFound) {
      return new Response(JSON.stringify({
        result: {
          parsed:    {},
          confidence: 'low',
          source:    'ai',
          rawInput:  text || '(image only)',
          processingMs: null,
          noEventFound: true,
          error:     aiParsed.reason || '이미지에서 일정 정보를 찾지 못했어요. 다시 시도하거나 직접 입력해주세요.',
        },
        tokensUsed: (message.usage?.input_tokens ?? 0) + (message.usage?.output_tokens ?? 0),
      }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }

    // 5. 사용량 기록은 3.5단계(AI 호출 직후)로 옮겼다.

    // Map AI result to NLParseResult shape (dates stay as ISO strings here;
    //    the client converts them to Date objects when needed)

    // v1.2.9 — response-side 가드:
    //  (1) title 25자 초과 = raw 발화 fallback 으로 간주, 잘라냄.
    //  (2) endAt <= startAt 이면 +12h (오후 보정).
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
        ? (ev.title.trim().length > 25 ? ev.title.trim().slice(0, 25) + '…' : ev.title.trim())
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
      if (startNormalized && endNormalized) {
        const s = new Date(startNormalized).getTime();
        const e = new Date(endNormalized).getTime();
        if (Number.isFinite(s) && Number.isFinite(e) && e <= s) {
          endNormalized = new Date(e + 12 * 60 * 60 * 1000).toISOString();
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
