/**
 * live-drawing Edge Function — 그리는 동안 상대 iPhone 의 Dynamic Island·잠금 화면에 획을 더한다(2.0 단계 D-2).
 *
 * 부르는 곳: 앱의 그리기 화면(src/hooks/useLiveDrawing.ts) — 획을 그을 때마다(2.5초에 한 번까지), 보낼 때, 그만둘 때.
 * 하는 일
 *   1. 로그인 토큰으로 그리는 사람을 확인한다(받는 사람 id 는 받지 않는다 — DB 가 커플에서 찾는다)
 *   2. live_drawing_target(093)이 «띄우기 · 고치기 · 기다리기 · 없음» 을 정한다
 *   3. Apple 에 보낸다
 * 응답 { live } = 상대 화면에 실시간으로 보이는 중인가. false 면 앱은 더 부르지 않는다
 *   (상대가 Android·옛 iPhone 이거나, APNs 키가 아직 없거나, 알림을 껐을 때 — 그림 보내기는 그대로 된다).
 */
import { createClient } from 'npm:@supabase/supabase-js';
// @ts-ignore — Deno 는 배포 시점에 상대 경로를 해석한다.
import { apnsReady, sendLiveActivity } from '../_shared/apns.ts';
// @ts-ignore — 위와 같은 이유
import { withCors } from '../_shared/cors.ts';

type Locale = 'ko' | 'en' | 'ja' | 'zh';

/** 요청 본문 */
interface Body {
  space_id?: string;
  /** src/lib/liveDrawing.ts 가 줄여 만든 획 글 */
  strokes?: string;
  /** 그리는 중 · 보냄 · 그만둠 */
  phase?: 'draw' | 'sent' | 'cancel';
}

/** live_drawing_target 의 한 줄 */
interface Target {
  action: 'start' | 'update' | 'wait' | 'none';
  token: string | null;
  sender_name: string | null;
  locale: Locale | null;
  receiver: string | null;
}

/** 획 글의 최대 길이 — 푸시 한 건이 4KB 를 넘으면 Apple 이 거절한다(이름·문구 자리를 남긴다) */
const MAX_STROKES_LENGTH = 3200;
/** 획 글에 올 수 있는 글자 — 36진 숫자와 구분점(다른 글은 받지 않는다) */
const STROKES_FORMAT = /^[0-9a-z.]*$/;
/** 이 시간 동안 새 획이 없으면 «그리는 중» 표시를 내린다(초) */
const STALE_AFTER = 180;
/** 다 그린 그림을 잠금 화면에 남겨 두는 시간(초) */
const KEEP_AFTER_SENT = 600;

/** 받는 사람 언어의 글 — 위젯(Swift)은 번역을 갖고 있지 않아 여기서 보낸다 */
const TEXT: Record<Locale, { drawing: (name: string) => string; done: string }> = {
  ko: { drawing: (n) => `${n ? `${n}님이` : '상대가'} 그리는 중`, done: '그림이 도착했어요' },
  en: { drawing: (n) => `${n || 'Your partner'} is drawing`, done: 'Your doodle is here' },
  ja: { drawing: (n) => `${n ? `${n}さん` : '相手'}が描いています`, done: '絵が届きました' },
  zh: { drawing: (n) => `${n || '对方'} 正在画`, done: '涂鸦到了' },
};

/** JSON 응답 */
function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);
  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    { auth: { autoRefreshToken: false, persistSession: false } },
  );

  // ── 1. 누가 그리나 ─────────────────────────────────────────────────────────
  const jwt = req.headers.get('Authorization')?.replace(/^Bearer /, '') ?? '';
  const { data: { user } } = await supabase.auth.getUser(jwt);
  if (!user) return json({ error: 'unauthorized' }, 401);

  const { space_id: space, strokes = '', phase = 'draw' } = (await req.json().catch(() => ({}))) as Body;
  if (typeof space !== 'string' || typeof strokes !== 'string' || !['draw', 'sent', 'cancel'].includes(phase)
    || strokes.length > MAX_STROKES_LENGTH || !STROKES_FORMAT.test(strokes)) {
    return json({ error: 'bad request' }, 400);
  }
  // 키가 없으면 DB 상태도 건드리지 않는다
  if (!apnsReady()) return json({ live: false });

  // ── 2. 어디로 ──────────────────────────────────────────────────────────────
  const { data, error } = await supabase
    .rpc('live_drawing_target', { p_sender: user.id, p_space: space, p_finish: phase !== 'draw' }).single();
  if (error) {
    console.error('[live-drawing] target:', error.message);
    return json({ error: 'server error' }, 500);
  }
  const target = data as Target;
  if (target.action === 'none') return json({ live: false });
  if (target.action === 'wait' || !target.token) return json({ live: true });

  // ── 3. 보내기 ──────────────────────────────────────────────────────────────
  const now = Math.floor(Date.now() / 1000);
  const text = TEXT[target.locale ?? 'ko'];
  const title = text.drawing(target.sender_name ?? '');
  const state = { s: strokes, done: phase === 'sent' };
  const aps = target.action === 'start'
    ? {
      timestamp: now, event: 'start', 'content-state': state, 'stale-date': now + STALE_AFTER,
      'attributes-type': 'LiveDrawingAttributes',
      attributes: { name: target.sender_name ?? '', drawing: title, done: text.done },
      // Apple 문서: iOS 18 이상에서 «고치는 토큰으로 갱신하겠다» 는 표시. 포럼에서는 효과가 엇갈려 실기로 확인할 것
      'input-push-token': 1,
      alert: { title, body: '' },
    }
    : phase === 'draw'
      ? { timestamp: now, event: 'update', 'content-state': state, 'stale-date': now + STALE_AFTER }
      // 보냈으면 잠금 화면에 잠깐 남기고, 그만뒀으면 바로 내린다
      : { timestamp: now, event: 'end', 'content-state': state, 'dismissal-date': phase === 'sent' ? now + KEEP_AFTER_SENT : now - 1 };

  const result = await sendLiveActivity(target.token, aps).catch((e) => ({ ok: false, gone: false, reason: String(e) }));
  if (!result.ok) {
    console.error('[live-drawing] apns:', target.action, result.reason);
    if (result.gone) {
      // 못 쓰는 토큰 — 띄우는 토큰이면 기기째, 고치는 토큰이면 그것만 지운다
      const devices = supabase.from('live_drawing_devices');
      await (target.action === 'start' ? devices.delete() : devices.update({ update_token: null })).eq('user_id', target.receiver);
    }
    return json({ live: false });
  }
  return json({ live: phase === 'draw' });
}));
