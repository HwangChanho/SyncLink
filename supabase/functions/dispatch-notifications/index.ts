/**
 * dispatch-notifications Edge Function
 *
 * Drains `notifications_queue` and delivers pending push notifications via
 * the Expo Push API. Triggered every minute by pg_cron job
 * `space-activity-dispatch` (see migration 021) — 커플 알림은 들어온 순간에도 불린다(092).
 * 두 호출이 겹쳐도 같은 줄은 한쪽만 집는다(claim_notifications).
 *
 * Flow:
 *   1. Claim up to BATCH_SIZE rows where sent_at IS NULL AND retry_count < MAX_RETRY
 *   2. Re-resolve recipient push_token (may have changed since enqueue)
 *   3. Build per-row Expo Push messages (localized title + body)
 *   4. POST to Expo Push API in chunks of 100
 *   5. Parse response → mark sent_at on success, increment retry_count on
 *      transient failure, NULL the user's push_token on DeviceNotRegistered
 *
 * Security:
 *   - 호출자 = pg_cron `space-activity-dispatch`. `Authorization: Bearer <DISPATCH_SECRET>`
 *     (Vault `dispatch_secret` 과 같은 값의 고정 시크릿 — **JWT 가 아니다**)
 *   - 🔴 config.toml 이 `verify_jwt = false` 라 게이트웨이 방어선이 없다 →
 *     핸들러 첫 줄의 `requireSharedSecret` 이 **유일한** 방어선이다.
 *   - DB 접근은 SUPABASE_SERVICE_ROLE_KEY(런타임 자동 주입)로 RLS 를 우회한다
 *
 * Cost:
 *   - Expo Push: free, unlimited
 *   - Edge Function invocations: 1/min = ~43k/month (~8% of free tier)
 */

import { createClient } from 'npm:@supabase/supabase-js';
// @ts-ignore — Deno 는 배포 시점에 상대 경로를 해석한다.
import { requireSharedSecret } from '../_shared/serviceAuth.ts';
import { expoAuthHeader } from '../_shared/expoPush.ts';

// ─── Constants ────────────────────────────────────────────────────────────────

/** How many queue rows to process per invocation (Expo recommends max 100/req). */
const BATCH_SIZE = 100;

/** After this many failed attempts, give up (row stays sent_at=NULL but ignored). */
const MAX_RETRY = 5;

/** Expo Push API endpoint. */
const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

// ─── Types ────────────────────────────────────────────────────────────────────

type NotificationType = 'event_added' | 'event_updated' | 'event_deleted' | 'message_received' | 'couple_nudge' | 'couple_ended' | 'couple_drawing' | 'couple_location_digest' | 'couple_join_request' | 'couple_join_approved' | 'couple_mood' | 'couple_draw_call' | 'couple_letter' | 'couple_answer' | 'couple_photo' | 'couple_date_request' | 'couple_date_answer' | 'couple_event_change' | 'couple_event_change_answer' | 'couple_call';

/** 받는 사람 앱 언어(users.locale, 085) — null 이면 한국어 */
type PushLocale = 'ko' | 'en' | 'ja' | 'zh';

interface QueueRow {
  id: string;
  space_id: string;
  recipient_user_id: string;
  actor_user_id: string | null;
  event_id: string | null;
  type: NotificationType;
  payload: {
    title?: string;
    start_at?: string;
    actor_nickname?: string;
    /** couple_location_digest — 위치를 준 횟수 */
    times?: number;
    /** couple_mood — 마음 이름(couple_moods.mood) */
    mood?: string;
    /** couple_letter — 아직 봉해진 편지가 열리는 날 'YYYY-MM-DD'. 없으면 지금 열 수 있다 */
    open_on?: string;
    /** couple_answer — 받는 사람도 이미 답해서 둘의 답이 열렸나 */
    opened?: boolean;
    /** couple_date_request·couple_date_answer — 청한 날 'YYYY-MM-DD'(청한 사람 달력) */
    day?: string;
    /** couple_event_change·couple_event_change_answer — 바꾸기인가 지우기인가 */
    kind?: 'edit' | 'delete';
    /** couple_date_answer·couple_event_change_answer — 좋다고 했나 */
    ok?: boolean;
    /** couple_date_answer — 안 되는 이유를 적었나(글은 싣지 않는다) */
    has_reason?: boolean;
  };
  retry_count: number;
}

interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  sound: 'default';
  data: {
    type: NotificationType;
    space_id: string;
    event_id: string | null;
    queue_id: string;
  };
}

/** 화면에 안 뜨는 알림 — 앱이 뒤에서 깨어나 그림 위젯을 새로 그린다(글·소리 없음) */
interface HeadlessPushMessage {
  to: string;
  _contentAvailable: true;
  priority: 'high';
  /** 앱(src/lib/drawingPushTask.ts)이 읽는 값 */
  data: { type: 'couple_drawing'; spaceId: string; name: string };
}

interface ExpoPushTicket {
  status: 'ok' | 'error';
  id?: string;
  message?: string;
  details?: {
    error?: string;
  };
}

interface ExpoPushResponse {
  data: ExpoPushTicket[];
}

// ─── Message builders ────────────────────────────────────────────────────────

/**
 * 커플 2.0 콕 찌르기 알림 문구(085 nudge_couple_partner 가 큐에 넣는다).
 * 앱 문구(src/locales 의 couple.nudge_push_*)와 같은 뜻으로 맞춘다 — 서버는 앱 번역 파일을 읽지 못해 여기 따로 둔다.
 *
 * @param name   - 보낸 사람 별명(비면 언어별 기본 호칭)
 * @param locale - 받는 사람 앱 언어
 * @returns 알림 제목·본문
 */
function buildCoupleNudge(name: string | undefined, locale: PushLocale): { title: string; body: string } {
  switch (locale) {
    case 'en':
      return { title: `${name || 'Your partner'} nudged you 💌`, body: "Today's question is waiting for your answer" };
    case 'ja':
      return { title: `${name ? name + 'さん' : '相手'}がつんつんしました 💌`, body: '今日の質問があなたの答えを待っています' };
    case 'zh':
      return { title: `${name || '对方'} 戳了戳你 💌`, body: '今天的问题在等你的回答' };
    default:
      return { title: `${name ? `${name}님이` : '상대가'} 콕 찔렀어요 💌`, body: '오늘의 질문이 답을 기다려요' };
  }
}

/**
 * 연결 끊김 알림 문구(090 end_couple 이 큐에 넣는다) — 사실 한 줄과 보관 기간만. 감정을 더하지 않는다.
 *
 * @param name   - 끊은 사람 별명(비면 언어별 기본 호칭)
 * @param locale - 받는 사람 앱 언어
 */
function buildCoupleEnded(name: string | undefined, locale: PushLocale): { title: string; body: string } {
  switch (locale) {
    case 'en':
      return { title: `${name || 'Your partner'} ended the connection`, body: 'Your photos and answers are kept for 30 days' };
    case 'ja':
      return { title: `${name ? name + 'さん' : '相手'}が連携を解除しました`, body: '写真と答えは30日間保管されます' };
    case 'zh':
      return { title: `${name || '对方'} 解除了连接`, body: '照片和回答会保留30天' };
    default:
      return { title: `${name ? `${name}님이` : '상대가'} 연결을 끊었어요`, body: '둘의 사진과 답은 30일 동안 보관돼요' };
  }
}

/** 그림 알림 문구(092) — 본문은 «눌러서 답장»까지 한 번에 알린다. */
function buildCoupleDrawing(name: string | undefined, locale: PushLocale): { title: string; body: string } {
  switch (locale) {
    case 'en':
      return { title: `${name || 'Your partner'} sent you a drawing 🖍️`, body: 'Tap to see it' };
    case 'ja':
      return { title: `${name ? name + 'さん' : '相手'}が絵を送りました 🖍️`, body: 'タップして見る' };
    case 'zh':
      return { title: `${name || '对方'} 给你画了一张画 🖍️`, body: '点击查看' };
    default:
      return { title: `${name ? `${name}님이` : '상대가'} 그림을 보냈어요 🖍️`, body: '눌러서 보기' };
  }
}

/** 같이 그리자고 부름(103 call_couple_to_draw) — 누르면 그리기 화면이 열리고, 상대가 긋는 획이 바로 보인다. */
function buildCoupleDrawCall(name: string | undefined, locale: PushLocale): { title: string; body: string } {
  switch (locale) {
    case 'en':
      return { title: `${name || 'Your partner'} wants to draw with you 🖍️`, body: 'Tap to draw together live' };
    case 'ja':
      return { title: `${name ? name + 'さん' : '相手'}がいっしょに描こうと呼んでいます 🖍️`, body: 'タップしていっしょに描く' };
    case 'zh':
      return { title: `${name || '对方'} 想和你一起画画 🖍️`, body: '点击一起画' };
    default:
      return { title: `${name ? `${name}님이` : '상대가'} 같이 그리자고 불러요 🖍️`, body: '눌러서 같이 그리기' };
  }
}

/** 초대 확인 요청(096) — 내 초대를 누가 수락했다. 누르면 홈에서 «○○님이 맞나요?»를 묻는다. */
function buildCoupleJoinRequest(name: string | undefined, locale: PushLocale): { title: string; body: string } {
  switch (locale) {
    case 'en':
      return { title: `${name || 'Someone'} accepted your invite 💌`, body: 'Tap to confirm it is them' };
    case 'ja':
      return { title: `${name ? name + 'さん' : '相手'}が招待を受けました 💌`, body: 'タップして確認してください' };
    case 'zh':
      return { title: `${name || '对方'} 接受了你的邀请 💌`, body: '点击确认是不是TA' };
    default:
      return { title: `${name ? `${name}님이` : '상대가'} 초대를 수락했어요 💌`, body: '맞는지 확인하면 연결돼요' };
  }
}

/** 초대 확인됨(096) — 부른 사람이 «맞아요»를 눌러 연결됐다. 받는 사람 = 초대를 수락한 사람. */
function buildCoupleJoinApproved(name: string | undefined, locale: PushLocale): { title: string; body: string } {
  switch (locale) {
    case 'en':
      return { title: `You and ${name || 'your partner'} are connected 💞`, body: 'Tap to open' };
    case 'ja':
      return { title: `${name ? name + 'さん' : '相手'}とつながりました 💞`, body: 'タップして見る' };
    case 'zh':
      return { title: `你和${name || '对方'}已连接 💞`, body: '点击查看' };
    default:
      return { title: `${name ? `${name}님과` : '둘이'} 연결됐어요 💞`, body: '눌러서 보기' };
  }
}

/**
 * 위치 제공 내역 알림(095 couple_location_daily) — 30일마다 «누구에게 몇 번» 줬는지(위치정보법 제19조 ③④). 받는 사람 = 위치의 주인.
 * @param name  - 위치를 받은 상대 별명
 * @param times - 지난 30일 동안 준 횟수
 */
function buildLocationDigest(name: string | undefined, times: number, locale: PushLocale): { title: string; body: string } {
  switch (locale) {
    case 'en':
      return { title: 'Your location sharing, last 30 days', body: `Shown to ${name || 'your partner'} ${times} times. Tap for details` };
    case 'ja':
      return { title: 'この30日間の位置共有', body: `${name ? name + 'さん' : '相手'}に${times}回表示しました。タップして見る` };
    case 'zh':
      return { title: '最近30天的位置共享', body: `已向${name || '对方'}显示${times}次，点击查看` };
    default:
      return { title: '지난 30일 위치 공유 내역', body: `${name ? `${name}님` : '상대'}에게 ${times}번 보냈어요. 눌러서 보기` };
  }
}

/** 마음 날씨 이름 → 받는 사람 언어. 앱 문구(src/locales 의 couple.mood_*)와 같은 뜻으로 맞춘다. */
const MOOD_PUSH: Record<PushLocale, Record<string, string>> = {
  ko: { sun: '☀️ 좋아요', miss: '💗 보고 싶어', cloud: '☁️ 그저 그래', rain: '🌧️ 슬퍼요', storm: '⚡ 화나요', moon: '🌙 피곤해' },
  en: { sun: '☀️ Happy', miss: '💗 Miss you', cloud: '☁️ So-so', rain: '🌧️ Sad', storm: '⚡ Upset', moon: '🌙 Tired' },
  ja: { sun: '☀️ うれしい', miss: '💗 会いたい', cloud: '☁️ まあまあ', rain: '🌧️ かなしい', storm: '⚡ おこ', moon: '🌙 つかれた' },
  zh: { sun: '☀️ 开心', miss: '💗 想你', cloud: '☁️ 一般般', rain: '🌧️ 难过', storm: '⚡ 生气', moon: '🌙 累了' },
};

/**
 * 마음 날씨 알림 문구(100 set_couple_mood 가 큐에 넣는다).
 * @param name   - 보낸 사람 별명(비면 언어별 기본 호칭)
 * @param mood   - 마음 이름
 * @param locale - 받는 사람 앱 언어
 */
function buildCoupleMood(name: string | undefined, mood: string, locale: PushLocale): { title: string; body: string } {
  const body = MOOD_PUSH[locale][mood] ?? '💌';
  switch (locale) {
    case 'en':
      return { title: `How ${name || 'your partner'} feels now`, body };
    case 'ja':
      return { title: `${name ? name + 'さん' : '相手'}の今の気持ち`, body };
    case 'zh':
      return { title: `${name || '对方'}现在的心情`, body };
    default:
      return { title: `${name ? `${name}님` : '상대'}의 지금 마음`, body };
  }
}

/** 일정 알림 한 줄 — «누가 · 무엇을 했다». 본문에는 일정 제목만 둔다. */
const EVENT_PUSH: Record<PushLocale, {
  /** 별명 → 주어(비면 기본 호칭). 띄어쓰기까지 담는다 — 일본어는 붙여 쓴다 */
  who: (name: string | undefined) => string;
  event_added: string;
  event_updated: string;
  event_deleted: string;
}> = {
  ko: { who: (n) => (n ? `${n}님이 ` : '상대가 '), event_added: '일정을 넣었어요', event_updated: '일정을 바꿨어요', event_deleted: '일정을 지웠어요' },
  en: { who: (n) => `${n || 'Your partner'} `, event_added: 'added a plan', event_updated: 'changed a plan', event_deleted: 'removed a plan' },
  ja: { who: (n) => `${n ? `${n}さん` : '相手'}が`, event_added: '予定を入れました', event_updated: '予定を変えました', event_deleted: '予定を消しました' },
  zh: { who: (n) => `${n || '对方'} `, event_added: '添加了日程', event_updated: '修改了日程', event_deleted: '删除了日程' },
};

/**
 * 편지 알림 문구(104 send_couple_letter·notify_opened_letters 가 큐에 넣는다).
 * @param name   - 보낸 사람 별명(비면 언어별 기본 호칭)
 * @param openOn - 열리는 날 'YYYY-MM-DD'(아직 봉해진 편지만). 달력 날짜라 시간대로 바꾸지 않는다
 * @param locale - 받는 사람 앱 언어
 */
function buildCoupleLetter(name: string | undefined, openOn: string | undefined, locale: PushLocale): { title: string; body: string } {
  const day = openOn && new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${openOn}T00:00:00Z`));
  switch (locale) {
    case 'en':
      return { title: `💌 A letter from ${name || 'your partner'}`, body: day ? `It opens on ${day}` : 'You can open it now' };
    case 'ja':
      return { title: `💌 ${name ? `${name}さん` : '相手'}からの手紙`, body: day ? `${day}に開きます` : '今すぐ開けます' };
    case 'zh':
      return { title: `💌 ${name || '对方'}的信`, body: day ? `${day}可以打开` : '现在就能打开' };
    default:
      return { title: `💌 ${name ? `${name}님` : '상대'}의 편지`, body: day ? `${day}에 열려요` : '지금 열 수 있어요' };
  }
}

/**
 * 상대가 오늘의 질문에 답했다(105). 답의 글은 싣지 않는다 — 내가 답해야 볼 수 있다.
 * @param name   - 답한 사람 별명(비면 언어별 기본 호칭)
 * @param opened - 받는 사람도 이미 답했나(= 지금 둘의 답을 볼 수 있다)
 * @param locale - 받는 사람 앱 언어
 */
function buildCoupleAnswer(name: string | undefined, opened: boolean, locale: PushLocale): { title: string; body: string } {
  switch (locale) {
    case 'en':
      return { title: `${name || 'Your partner'} answered today's question 💬`, body: opened ? 'Both answers are open now' : 'Answer too and you can see it' };
    case 'ja':
      return { title: `${name ? name + 'さん' : '相手'}が今日の質問に答えました 💬`, body: opened ? 'ふたりの答えが開きました' : 'あなたも答えると見られます' };
    case 'zh':
      return { title: `${name || '对方'} 回答了今天的问题 💬`, body: opened ? '两个人的回答都打开了' : '你也回答后就能看到' };
    default:
      return { title: `${name ? `${name}님이` : '상대가'} 오늘의 질문에 답했어요 💬`, body: opened ? '둘의 답이 열렸어요' : '나도 답하면 볼 수 있어요' };
  }
}

/** 상대가 사진을 올렸다(105) — 여러 장이어도 한 번만 오므로 장수는 적지 않는다. */
function buildCouplePhoto(name: string | undefined, locale: PushLocale): { title: string; body: string } {
  switch (locale) {
    case 'en':
      return { title: `${name || 'Your partner'} added a new photo 📷`, body: 'Tap to see it' };
    case 'ja':
      return { title: `${name ? name + 'さん' : '相手'}が新しい写真を載せました 📷`, body: 'タップして見る' };
    case 'zh':
      return { title: `${name || '对方'} 上传了新照片 📷`, body: '点击查看' };
    default:
      return { title: `${name ? `${name}님이` : '상대가'} 새 사진을 올렸어요 📷`, body: '눌러서 보기' };
  }
}

/** 약속 알림의 본문 «1월 9일 · 영화 보기». 달력 날짜라 시간대로 바꾸지 않는다 */
function planLine(payload: QueueRow['payload'], locale: PushLocale): string {
  const day = payload.day && new Intl.DateTimeFormat(locale, { month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${payload.day}T00:00:00Z`));
  return [day, payload.title?.trim()].filter(Boolean).join(' · ');
}

/** 상대가 약속을 청했다(109 send_couple_date_request). */
function buildDateRequest(name: string | undefined, payload: QueueRow['payload'], locale: PushLocale): { title: string; body: string } {
  const body = planLine(payload, locale);
  switch (locale) {
    case 'en':
      return { title: `${name || 'Your partner'} wants to make plans 📅`, body };
    case 'ja':
      return { title: `${name ? name + 'さん' : '相手'}から約束のお誘いです 📅`, body };
    case 'zh':
      return { title: `${name || '对方'} 想和你约个时间 📅`, body };
    default:
      return { title: `${name ? `${name}님이` : '상대가'} 약속을 잡고 싶어 해요 📅`, body };
  }
}

/**
 * 청한 약속에 답이 왔다(109 answer_couple_date_request).
 * 안 되는 이유는 잠금화면에 보이지 않게 싣지 않고, 적었다는 것만 알린다.
 */
function buildDateAnswer(name: string | undefined, payload: QueueRow['payload'], locale: PushLocale): { title: string; body: string } {
  const ok = payload.ok === true;
  const line = planLine(payload, locale);
  const why = payload.has_reason === true;
  switch (locale) {
    case 'en':
      return { title: ok ? `${name || 'Your partner'} said yes 💛` : `${name || 'Your partner'} can't make it this time`, body: why ? `${line} · Tap to see why` : line };
    case 'ja':
      return { title: ok ? `${name ? name + 'さん' : '相手'}がOKしました 💛` : `${name ? name + 'さん' : '相手'}は今回は難しいそうです`, body: why ? `${line} · タップして理由を見る` : line };
    case 'zh':
      return { title: ok ? `${name || '对方'} 答应了 💛` : `${name || '对方'} 这次不方便`, body: why ? `${line} · 点击查看原因` : line };
    default:
      return { title: ok ? `${name ? `${name}님이` : '상대가'} 좋다고 했어요 💛` : `${name ? `${name}님이` : '상대가'} 이번엔 어렵대요`, body: why ? `${line} · 눌러서 이유 보기` : line };
  }
}

/** 내 일정을 상대가 바꾸거나 지우고 싶어 한다(111 send_couple_event_change). 본문 = 일정 제목 */
function buildEventChange(name: string | undefined, payload: QueueRow['payload'], locale: PushLocale): { title: string; body: string } {
  const body = payload.title?.trim() || '우리하루';
  const del = payload.kind === 'delete';
  switch (locale) {
    case 'en':
      return { title: `${name || 'Your partner'} asks to ${del ? 'delete' : 'change'} an event ✏️`, body };
    case 'ja':
      return { title: `${name ? name + 'さん' : '相手'}が予定を${del ? '削除' : '変更'}したいそうです ✏️`, body };
    case 'zh':
      return { title: `${name || '对方'} 想${del ? '删除' : '修改'}日程 ✏️`, body };
    default:
      return { title: `${name ? `${name}님이` : '상대가'} 일정을 ${del ? '지우고' : '바꾸고'} 싶어 해요 ✏️`, body };
  }
}

/** 홈에서 상대가 불렀다(112 call_couple_partner) */
function buildCoupleCall(name: string | undefined, locale: PushLocale): { title: string; body: string } {
  switch (locale) {
    case 'en':
      return { title: `${name || 'Your partner'} is calling you 👋`, body: 'Tap to come over' };
    case 'ja':
      return { title: `${name ? name + 'さん' : '相手'}が呼んでいます 👋`, body: 'タップして会いに行く' };
    case 'zh':
      return { title: `${name || '对方'} 在叫你 👋`, body: '点击去看看' };
    default:
      return { title: `${name ? `${name}님이` : '상대가'} 불러요 👋`, body: '눌러서 보러 가기' };
  }
}

/**
 * 큐 한 줄의 알림 제목·본문을 받는 사람 언어로 만든다.
 * @param row    - 보낼 줄
 * @param locale - 받는 사람 앱 언어
 */
function buildMessage(row: QueueRow, locale: PushLocale): { title: string; body: string } {
  const name = row.payload.actor_nickname?.trim() || undefined;
  // v1.2.0 메신저용 payload 키.
  const spaceName = (row.payload as { space_name?: string }).space_name?.trim();
  const preview   = (row.payload as { preview?: string }).preview?.trim();

  switch (row.type) {
    case 'event_added':
    case 'event_updated':
    case 'event_deleted': {
      const text = EVENT_PUSH[locale];
      return { title: text.who(name) + text[row.type], body: row.payload.title?.trim() || '우리하루' };
    }
    case 'message_received':
      return {
        title: spaceName ? `${spaceName} · ${name ?? '멤버'}` : (name ?? '멤버'),
        body:  preview && preview.length > 0 ? preview : '새 메시지',
      };
    case 'couple_nudge':
      return buildCoupleNudge(name, locale);
    case 'couple_ended':
      return buildCoupleEnded(name, locale);
    case 'couple_drawing':
      return buildCoupleDrawing(name, locale);
    case 'couple_draw_call':
      return buildCoupleDrawCall(name, locale);
    case 'couple_location_digest':
      return buildLocationDigest(name, row.payload.times ?? 0, locale);
    case 'couple_join_request':
      return buildCoupleJoinRequest(name, locale);
    case 'couple_join_approved':
      return buildCoupleJoinApproved(name, locale);
    case 'couple_mood':
      return buildCoupleMood(name, row.payload.mood ?? '', locale);
    case 'couple_letter':
      return buildCoupleLetter(name, row.payload.open_on, locale);
    case 'couple_answer':
      return buildCoupleAnswer(name, row.payload.opened === true, locale);
    case 'couple_photo':
      return buildCouplePhoto(name, locale);
    case 'couple_date_request':
      return buildDateRequest(name, row.payload, locale);
    case 'couple_date_answer':
      return buildDateAnswer(name, row.payload, locale);
    case 'couple_event_change':
      return buildEventChange(name, row.payload, locale);
    case 'couple_event_change_answer':
      // «좋다고 했어요 / 이번엔 어렵대요» + 일정 제목 — 약속의 답과 같은 글이다(날짜 칸은 없어 제목만 나온다)
      return buildDateAnswer(name, row.payload, locale);
    case 'couple_call':
      return buildCoupleCall(name, locale);
  }
}

// ─── Expo Push delivery ─────────────────────────────────────────────────────

/**
 * Send a chunk of messages to Expo Push API.
 * Returns the per-message ticket array (same order as input).
 * Throws on network failure — caller treats whole chunk as transient failure.
 */
async function sendExpoChunk(
  messages: (ExpoPushMessage | HeadlessPushMessage)[],
): Promise<ExpoPushTicket[]> {
  const response = await fetch(EXPO_PUSH_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'Accept-Encoding': 'gzip, deflate',
      // Expo 푸시 인증 헤더(강화 보안 대비) — EXPO_ACCESS_TOKEN 이 있을 때만 붙는다.
      ...expoAuthHeader(),
    },
    body: JSON.stringify(messages),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Expo HTTP ${response.status}: ${text}`);
  }

  const json = (await response.json()) as ExpoPushResponse;
  return json.data ?? [];
}

// ─── Main handler ────────────────────────────────────────────────────────────

Deno.serve(async (req: Request): Promise<Response> => {
  // v1.1.4 — pg_cron 이 service_role JWT 대신 DISPATCH_SECRET 헤더로 호출한다
  // (Vault 에 service_role 키를 넣지 않기 위함). Authorization: Bearer <DISPATCH_SECRET>.
  //
  // 🔴 2026-09-13 — fail-open 제거. 예전 코드는 `if (dispatchSecret) { ...검사... }`
  //    형태여서 **환경변수가 비면 검사를 통째로 건너뛰었다.** verify_jwt=false 라
  //    게이트웨이도 안 막으니, 시크릿이 사라지는 순간 누구나 큐를 비우고
  //    전 사용자에게 푸시를 쏘게 할 수 있는 구조였다.
  //    requireSharedSecret 은 fail-closed 다 — 시크릿이 없으면 통과가 아니라 500.
  //    (reactivation-push·smart-reminder·sync-google-calendar 와 같은 방식)
  const denied = requireSharedSecret(req, 'DISPATCH_SECRET');
  if (denied) return denied;

  const supabaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

  if (!supabaseUrl || !serviceRoleKey) {
    return new Response(
      JSON.stringify({ error: 'missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } },
    );
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey);

  try {
    // ─── 1. Fetch pending queue rows ──────────────────────────────────────
    const { data: rows, error: fetchError } = await supabase
      .rpc('claim_notifications', { p_limit: BATCH_SIZE, p_max_retry: MAX_RETRY });

    if (fetchError) throw fetchError;
    if (!rows || rows.length === 0) {
      return new Response(JSON.stringify({ processed: 0 }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }

    const queueRows = rows as QueueRow[];

    // ─── 2. Resolve push tokens (re-fetch to handle stale tokens) ─────────
    const recipientIds = [...new Set(queueRows.map((r) => r.recipient_user_id))];
    const { data: userRows, error: userError } = await supabase
      .from('users')
      .select('id, push_token, push_enabled, notification_preferences, locale')
      .in('id', recipientIds);

    if (userError) throw userError;

    type UserRow = {
      id: string;
      push_token: string | null;
      push_enabled: boolean | null;
      notification_preferences: Record<string, unknown> | null;
      locale: PushLocale | null;
    };

    const userMap = new Map<string, UserRow>(
      ((userRows ?? []) as UserRow[]).map((u) => [u.id, u]),
    );

    // ─── 3. Build messages, separating skip / send buckets ────────────────
    const messages: ExpoPushMessage[] = [];
    const messageRowIds: string[] = []; // parallel array — index ↔ queue row id
    const headless: HeadlessPushMessage[] = []; // 그림 위젯을 새로 그리라는 조용한 알림
    const skipRowIds: string[] = []; // mark as sent to drop from queue (no retry)

    for (const row of queueRows) {
      const user = userMap.get(row.recipient_user_id);

      // Recipient gone, push disabled, no token, or per-category toggle off → drop
      // 커플 콕 찌르기·연결 끊김·그림은 «Space 활동» 분류가 아니므로 그 토글을 보지 않는다(전체 푸시 끄기만 따른다).
      const isCouple = row.type.startsWith('couple_');
      if (
        !user ||
        !user.push_token ||
        user.push_enabled === false ||
        (!isCouple &&
          user.notification_preferences &&
          user.notification_preferences['space_activity'] === false)
      ) {
        skipRowIds.push(row.id);
        continue;
      }

      const { title, body } = buildMessage(row, user.locale ?? 'ko');
      messages.push({
        to: user.push_token,
        title,
        body,
        sound: 'default',
        data: {
          type: row.type,
          space_id: row.space_id,
          event_id: row.event_id,
          queue_id: row.id,
        },
      });
      messageRowIds.push(row.id);
      if (row.type === 'couple_drawing') {
        headless.push({ to: user.push_token, _contentAvailable: true, priority: 'high', data: { type: 'couple_drawing', spaceId: row.space_id, name: row.payload.actor_nickname ?? '' } });
      }
    }

    // Mark skip rows as "sent" so they're removed from the pending pool.
    // Using sent_at=now() with a marker in last_error so the audit trail is clear.
    if (skipRowIds.length > 0) {
      await supabase
        .from('notifications_queue')
        .update({ sent_at: new Date().toISOString(), last_error: 'skipped:no-eligible-recipient' })
        .in('id', skipRowIds);
    }

    if (messages.length === 0) {
      return new Response(
        JSON.stringify({ processed: queueRows.length, sent: 0, skipped: skipRowIds.length }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    // ─── 4. Deliver via Expo Push ─────────────────────────────────────────
    let tickets: ExpoPushTicket[] = [];
    try {
      tickets = await sendExpoChunk(messages);
    } catch (err) {
      // Transient failure — bump retry_count for everything in this batch
      const errMsg = err instanceof Error ? err.message : String(err);
      console.error('[dispatch-notifications] Expo chunk failed:', errMsg);

      // Increment retry_count for all attempted rows
      for (const rowId of messageRowIds) {
        const original = queueRows.find((r) => r.id === rowId);
        if (!original) continue;
        await supabase
          .from('notifications_queue')
          .update({ retry_count: original.retry_count + 1, last_error: errMsg.slice(0, 500) })
          .eq('id', rowId);
      }

      return new Response(
        JSON.stringify({ processed: queueRows.length, sent: 0, transient_error: errMsg }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    // 위젯 갱신용은 실패해도 그만이다 — 보이는 알림은 이미 갔고, 앱을 열면 위젯이 새로 그려진다
    if (headless.length > 0) {
      await sendExpoChunk(headless).catch((err: unknown) => {
        console.warn('[dispatch-notifications] headless push failed:', err instanceof Error ? err.message : String(err));
      });
    }

    // ─── 5. Process per-message tickets ───────────────────────────────────
    let okCount = 0;
    let errCount = 0;
    const tokensToRevoke: string[] = []; // userIds whose tokens are dead

    for (let i = 0; i < tickets.length; i++) {
      const ticket = tickets[i];
      const rowId = messageRowIds[i];
      const row = queueRows.find((r) => r.id === rowId);
      if (!row) continue;

      if (ticket.status === 'ok') {
        await supabase
          .from('notifications_queue')
          .update({ sent_at: new Date().toISOString() })
          .eq('id', rowId);
        okCount++;
      } else {
        const detailErr = ticket.details?.error ?? '';
        const errMsg = ticket.message ?? 'Expo error';

        // DeviceNotRegistered → token is dead, revoke it
        if (detailErr === 'DeviceNotRegistered') {
          tokensToRevoke.push(row.recipient_user_id);
          // Mark this row as sent so we don't keep retrying
          await supabase
            .from('notifications_queue')
            .update({
              sent_at: new Date().toISOString(),
              last_error: 'DeviceNotRegistered',
            })
            .eq('id', rowId);
        } else {
          // Other errors → retry next minute
          await supabase
            .from('notifications_queue')
            .update({
              retry_count: row.retry_count + 1,
              last_error: `${errMsg}${detailErr ? ` (${detailErr})` : ''}`.slice(0, 500),
            })
            .eq('id', rowId);
        }
        errCount++;
      }
    }

    // Revoke dead tokens (set push_token to NULL)
    if (tokensToRevoke.length > 0) {
      const uniq = [...new Set(tokensToRevoke)];
      await supabase.from('users').update({ push_token: null }).in('id', uniq);
    }

    console.log(
      `[dispatch-notifications] processed=${queueRows.length} sent=${okCount} err=${errCount} skipped=${skipRowIds.length} revoked=${tokensToRevoke.length}`,
    );

    return new Response(
      JSON.stringify({
        processed: queueRows.length,
        sent: okCount,
        errors: errCount,
        skipped: skipRowIds.length,
        revoked_tokens: tokensToRevoke.length,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[dispatch-notifications] Fatal error:', message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});
