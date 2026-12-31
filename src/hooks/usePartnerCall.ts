/**
 * usePartnerCall — 홈에서 상대 부르기(112). 누르면 상대 휴대폰에 «불러요» 알림이 가고, 1분 뒤에 다시 부를 수 있다.
 * (연결할 상대를 초대하는 «부르기»는 useCoupleCall — 다른 일이다)
 *
 * @param spaceId - 커플 공간 id
 * @returns left = 다시 부를 때까지 남은 초(0 이면 부를 수 있다) · call = 부르기(실패하면 던진다)
 */
import { useCallback, useEffect, useState } from 'react';
import { recall, remember } from '@/lib/spaceCache';
import { callPartner } from '@/services/coupleService';

const KIND = 'call_until';

/** 남은 초 — 다른 탭에 다녀와도 이어지게 끝나는 때를 들고 있는다 */
const secondsLeft = (spaceId: string) => Math.max(0, Math.ceil(((recall<number>(KIND, spaceId) ?? 0) - Date.now()) / 1000));

export function usePartnerCall(spaceId: string): { left: number; call: () => Promise<void> } {
  const [left, setLeft] = useState(() => secondsLeft(spaceId));
  // 상대를 바꾸면 그 상대의 남은 초로
  useEffect(() => { setLeft(secondsLeft(spaceId)); }, [spaceId]);

  const cooling = left > 0;
  useEffect(() => {
    if (!cooling) return undefined;
    const timer = setInterval(() => setLeft(secondsLeft(spaceId)), 1000);
    return () => clearInterval(timer);
  }, [cooling, spaceId]);

  const call = useCallback(async () => {
    const wait = await callPartner(spaceId);
    remember(KIND, spaceId, Date.now() + wait * 1000);
    setLeft(secondsLeft(spaceId));
  }, [spaceId]);

  return { left, call };
}
