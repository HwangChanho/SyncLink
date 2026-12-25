/**
 * coupleDrawRoomService — 함께 그리기 통로(Supabase Realtime 비공개 채널)와 «부르기»만 담당한다(103).
 *
 * 통로를 지나간 획은 서버에 저장되지 않는다. 들어올 수 있는 사람은 DB 규칙(can_use_couple_draw_topic)이 정한다.
 */
import { supabase } from '@/lib/supabase';
import type { RoomMessage } from '@/lib/drawRoom';
import { supa } from './space/_internals';

/** 앞 통로를 닫는 중 — 같은 이름의 채널이 겹치면 오류가 나므로 다 닫힌 뒤에 새로 연다 */
let closing: Promise<unknown> = Promise.resolve();
/** 지금 열린 통로 — 화면이 두 겹이면 나중 것만 쓴다(같은 이름이라 채널 하나를 나눠 쓰다가 함께 죽는다) */
let current: DrawRoom | null = null;

/** 소켓이 끊기는 중이면 다 끊길 때까지 기다린다 — 그사이 들어가면 supabase-js 가 다시 붙지 않는다(2.103) */
async function settled(): Promise<void> {
  for (let i = 0; i < 40 && supabase.realtime.isDisconnecting(); i += 1) await new Promise((r) => setTimeout(r, 50));
}

export interface DrawRoom {
  say: (message: RoomMessage) => void;
  close: () => void;
}

/**
 * 통로를 연다. 끊기면 supabase-js 가 스스로 다시 붙고, 붙을 때마다 «나 여기 있어요»를 다시 알린다.
 *
 * @param on.message - 상대의 말
 * @param on.here    - 상대가 들어오거나(true) 나감(false)
 */
export function openDrawRoom(
  spaceId: string,
  me: string,
  on: { message: (m: RoomMessage) => void; here: (here: boolean) => void },
): DrawRoom {
  let channel: ReturnType<typeof supabase.channel> | null = null;
  let closed = false;
  current?.close();

  void closing.then(async () => {
    // 비공개 채널은 들어갈 때 로그인 증표를 본다
    await supabase.realtime.setAuth();
    await settled();
    if (closed) return;
    const opened = supabase.channel(`couple-draw:${spaceId}`, { config: { private: true, presence: { key: me } } });
    channel = opened;
    opened
      .on('broadcast', { event: 'draw' }, ({ payload }) => {
        const { from, m } = payload as { from: string; m: RoomMessage };
        // 내 다른 기기(폰과 웹을 같이 켬)의 말은 듣지 않는다 — 상대 획과 섞인다
        if (from !== me) on.message(m);
      })
      .on('presence', { event: 'sync' }, () => on.here(Object.keys(opened.presenceState()).some((id) => id !== me)))
      // 이미 있던 상대가 다시 붙어도 알려 준다 — 그사이 못 들은 말을 채워야 한다
      .on('presence', { event: 'join' }, ({ key }) => { if (key !== me) on.here(true); })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') { void opened.track({}); return; }
        on.here(false);
        // 홈에서 들어오면 홈의 위치 통로가 닫히면서 supabase-js 가 소켓을 끊는데, 막 들어온 이 통로까지 함께 끊기고
        // «일부러 끊은 것»이라 다시 붙지 않는다(2.103) → 직접 잇는다. 이미 붙어 있거나 스스로 붙는 중이면 아무 일도 안 한다
        setTimeout(() => { if (!closed) supabase.realtime.connect(); }, 0);
      });
  }).catch(() => on.here(false));

  const room: DrawRoom = {
    say: (m) => { void channel?.send({ type: 'broadcast', event: 'draw', payload: { from: me, m } }); },
    close: () => {
      if (closed) return;
      closed = true;
      if (current === room) current = null;
      if (channel) closing = supabase.removeChannel(channel).catch(() => undefined);
    },
  };
  current = room;
  return room;
}

/**
 * 상대에게 «같이 그려요» 알림을 보낸다(10분에 한 번 — 그 안에 또 부르면 서버가 조용히 넘어간다).
 * @throws 끊긴 연결 · 서버 오류
 */
export async function callToDraw(spaceId: string): Promise<void> {
  const { error } = await supa.rpc('call_couple_to_draw', { p_space: spaceId }) as { error: { message?: string } | null };
  if (error) throw new Error(error.message ?? 'call_couple_to_draw 실패');
}
