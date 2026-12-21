/**
 * liveDrawingDevice — 이 iPhone 의 실시간 현황 토큰을 서버에 맡긴다(2.0 단계 D-2, modules/live-drawing).
 *
 * 🔴 상대가 그리기 시작하면 iOS 가 앱을 화면 없이 깨워 새 토큰을 준다 → 그때도 돌아야 하므로 index.js 가 라우터보다 먼저 부른다.
 * iPhone 만 해당 — Android·웹에는 네이티브 모듈이 없어 아무 일도 하지 않는다.
 */
import { requireOptionalNativeModule } from 'expo-modules-core';
import { logError } from './errorLogger';
import { supabase } from './supabase';

interface LiveDrawingModule {
  /** onStartToken = 띄우는 토큰 · onUpdateToken = 지금 뜬 현황을 고치는 토큰 */
  addListener(event: 'onStartToken' | 'onUpdateToken', listener: (event: { token: string }) => void): void;
  /** 떠 있는 현황을 모두 내린다 */
  endAll(): Promise<void>;
}

const native = requireOptionalNativeModule<LiveDrawingModule>('LiveDrawing');
/** 마지막 «띄우는 토큰» — 로그인 전에 왔으면 로그인한 뒤 맡긴다 */
let startToken: string | null = null;

/** 토큰을 서버에 맡긴다(로그인 전이면 조용히 넘어간다) */
async function register(kind: 'start' | 'update', token: string): Promise<void> {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 손으로 관리하는 타입에 없는 RPC
  const { data, error } = await (supabase as any).rpc('register_live_token', { p_kind: kind, p_token: token });
  if (error) logError({ context: `live_drawing.${kind}_token`, error });
  // 토큰보다 «끝»이 먼저 지나갔다 — 아무도 끝내 주지 않으므로 여기서 내린다
  else if (data === true) await native?.endAll();
}

/** 토큰을 지켜보기 시작한다(iPhone 전용 — index.js 에서 한 번) */
export function watchLiveDrawingTokens(): void {
  if (!native) return;
  native.addListener('onStartToken', ({ token }) => {
    startToken = token;
    void register('start', token);
  });
  native.addListener('onUpdateToken', ({ token }) => { void register('update', token); });
  supabase.auth.onAuthStateChange((event) => {
    // 콜백 안에서 supabase 를 바로 부르면 잠금이 걸린다(supabase-js 안내) → 다음 차례에
    if (event === 'SIGNED_IN' && startToken) setTimeout(() => { if (startToken) void register('start', startToken); }, 0);
  });
}

/** 로그아웃 직전 — 이 기기에 더 띄우지 않게 하고 떠 있는 것도 내린다. 실패해도 로그아웃을 막지 않는다 */
export async function forgetLiveDrawingDevice(): Promise<void> {
  if (!native) return;
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- 손으로 관리하는 타입에 없는 RPC
    await (supabase as any).rpc('forget_live_device');
    await native.endAll();
  } catch (error) {
    logError({ context: 'live_drawing.forget', error });
  }
}
