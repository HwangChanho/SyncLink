/**
 * apns — Apple 푸시 서버에 «실시간 현황(Live Activity)» 을 직접 보낸다(2.0 단계 D-2).
 *
 * 왜 Expo 푸시를 쓰지 않나: Expo 의 실시간 현황 안내도 APNs 직접 호출을 쓴다(expo.dev/blog/live-activities-with-expo-end-to-end-client-and-backend).
 * 시크릿(LEAD 가 Apple 개발자 사이트에서 만든 APNs 키): APNS_KEY_P8 · APNS_KEY_ID · APNS_TEAM_ID.
 *   하나라도 없으면 apnsReady() 가 false — 부르는 쪽은 «실시간 없이» 조용히 넘어간다.
 * APNS_SANDBOX=1 이면 개발용 서버로 보낸다(Xcode 로 직접 설치한 앱만 해당 — TestFlight·App Store 는 운영 서버).
 */

/** 앱 번들 id — 실시간 현황 주제는 뒤에 고정 글이 붙는다 */
const TOPIC = 'io.synclink.app.push-type.liveactivity';
/** 인증 글(JWT)을 다시 만드는 간격 — Apple 은 20분보다 자주 만들면 거절하고, 1시간이 지나면 만료시킨다 */
const JWT_LIFE_MS = 45 * 60 * 1000;

/** 함수가 살아 있는 동안 인증 글을 다시 쓴다 */
let cachedJwt: { value: string; madeAt: number } | null = null;

/** 필요한 시크릿이 모두 있나 */
export function apnsReady(): boolean {
  return ['APNS_KEY_P8', 'APNS_KEY_ID', 'APNS_TEAM_ID'].every((name) => !!Deno.env.get(name));
}

/** 바이트 → base64url */
function base64url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Apple 이 요구하는 ES256 인증 글을 만든다(45분 동안 다시 씀) */
async function apnsJwt(): Promise<string> {
  if (cachedJwt && Date.now() - cachedJwt.madeAt < JWT_LIFE_MS) return cachedJwt.value;
  // .p8 = PEM 으로 감싼 PKCS#8. 시크릿에 줄바꿈이 «\n» 글자로 들어온 경우도 받는다
  const body = Deno.env.get('APNS_KEY_P8')!.replace(/\\n/g, '').replace(/-----[^-]+-----/g, '').replace(/\s/g, '');
  const key = await crypto.subtle.importKey(
    'pkcs8', Uint8Array.from(atob(body), (c) => c.charCodeAt(0)), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign'],
  );
  const encode = (value: unknown) => base64url(new TextEncoder().encode(JSON.stringify(value)));
  const now = Date.now();
  const head = `${encode({ alg: 'ES256', kid: Deno.env.get('APNS_KEY_ID') })}.${encode({ iss: Deno.env.get('APNS_TEAM_ID'), iat: Math.floor(now / 1000) })}`;
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(head));
  cachedJwt = { value: `${head}.${base64url(new Uint8Array(signature))}`, madeAt: now };
  return cachedJwt.value;
}

/** 보낸 결과. gone = 그 토큰은 이제 쓸 수 없다(지워야 한다) */
export interface ApnsResult {
  ok: boolean;
  gone: boolean;
  /** 실패 까닭(Apple 이 준 글) */
  reason?: string;
}

/**
 * 실시간 현황 푸시 한 건.
 * @param token - start_token 또는 update_token
 * @param aps   - Apple 형식의 aps 내용(event·content-state …)
 * @returns 결과. 네트워크 오류는 그대로 던진다
 */
export async function sendLiveActivity(token: string, aps: Record<string, unknown>): Promise<ApnsResult> {
  const host = Deno.env.get('APNS_SANDBOX') ? 'api.sandbox.push.apple.com' : 'api.push.apple.com';
  const res = await fetch(`https://${host}/3/device/${token}`, {
    method: 'POST',
    headers: {
      authorization: `bearer ${await apnsJwt()}`,
      'apns-topic': TOPIC,
      'apns-push-type': 'liveactivity',
      'apns-priority': '10',
      // 1분 안에 못 가면 버린다 — 늦게 도착한 «그리는 중» 은 거짓말이 된다
      'apns-expiration': String(Math.floor(Date.now() / 1000) + 60),
    },
    body: JSON.stringify({ aps }),
  });
  if (res.ok) {
    await res.body?.cancel();
    return { ok: true, gone: false };
  }
  const reason = ((await res.json().catch(() => ({}))) as { reason?: string }).reason ?? `http ${res.status}`;
  return { ok: false, gone: res.status === 410 || reason === 'BadDeviceToken' || reason === 'ExpiredToken', reason };
}
