/**
 * useLiveDrawing — 그리는 동안 획을 상대 iPhone 의 Dynamic Island·잠금 화면으로 보낸다(2.0 단계 D-2).
 *
 * 한 획을 다 그을 때마다, 2.5초에 한 번까지(iOS 가 실시간 현황을 고치는 횟수를 제한한다).
 * 상대가 받을 수 없으면(Android·옛 iPhone·알림 끔) 서버가 live=false 로 답하고, 그때부터 부르지 않는다.
 * 상대가 이미 같은 종이에 들어와 있으면 쉰다 — 눈앞에서 보고 있다(useDrawTogether).
 * 실패해도 그리기·보내기는 그대로 된다 — 실시간은 덤이다.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { encodeLive } from '@/lib/liveDrawing';
import type { Stroke } from '@/lib/drawing';
import { sendLiveDrawing } from '@/services/coupleDrawingService';

/** 보내는 간격(ms) */
const INTERVAL = 2500;

/**
 * @param spaceId - 커플 공간
 * @param mine    - 내 획. 이것이 바뀔 때만 보낸다(상대가 두고 간 획만으로 «내가 그리는 중»이 뜨지 않게)
 * @param all     - 보여 줄 획 전부(상대 획 + 내 획)
 * @param paused  - 상대가 같은 종이에 있음
 * @returns live = 상대 화면에 보이는 중 · finish = 보냈다고 알린다(부르지 않고 화면을 떠나면 «그만둠»)
 */
export function useLiveDrawing(spaceId: string, mine: Stroke[], all: Stroke[], paused: boolean): { live: boolean; finish: () => void } {
  const [live, setLive] = useState(false);
  /** 받을 수 없다고 확인됨 — 이 그림에서는 더 묻지 않는다 */
  const off = useRef(false);
  /** 한 번이라도 보이기 시작했나(끝을 알려야 하나) */
  const shown = useRef(false);
  const lastAt = useRef(0);
  const latest = useRef({ all, paused });
  latest.current = { all, paused };

  useEffect(() => {
    // 첫 획 전에는 띄우지 않는다. 다 지웠을 때는 빈 종이도 보낸다(지운 그림이 남아 있지 않게)
    if (latest.current.paused || off.current || (mine.length === 0 && !shown.current)) return undefined;
    const wait = Math.max(0, lastAt.current + INTERVAL - Date.now());
    const timer = setTimeout(() => {
      if (latest.current.paused) return;
      lastAt.current = Date.now();
      sendLiveDrawing(spaceId, 'draw', encodeLive(latest.current.all))
        .then((ok) => {
          off.current = !ok;
          if (ok) shown.current = true;
          setLive(ok);
        })
        .catch(() => { off.current = true; setLive(false); });
    }, wait);
    return () => clearTimeout(timer);
  }, [spaceId, mine]);

  /** 끝을 한 번만 알린다 */
  const end = useCallback((phase: 'sent' | 'cancel') => {
    if (!shown.current) return;
    shown.current = false;
    off.current = true;
    sendLiveDrawing(spaceId, phase, encodeLive(latest.current.all)).catch(() => undefined);
  }, [spaceId]);

  // 보내지 않고 화면을 떠남
  useEffect(() => () => end('cancel'), [end]);

  return { live, finish: useCallback(() => end('sent'), [end]) };
}
