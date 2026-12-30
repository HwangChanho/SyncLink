/**
 * useProPartner — 내 Pro 를 함께 쓰는 상대(097: 상대가 여럿이면 고른 한 사람만).
 * 상대가 하나면 서버에 묻지 않고 그 사람이다.
 */
import { useCallback, useEffect, useState } from 'react';
import { logError } from '@/lib/errorLogger';
import { getProSpace, setProSpace } from '@/services/couplePlanService';
import type { CoupleSummary } from '@/services/coupleService';
import { useCoupleStore } from '@/stores/coupleStore';
import { withWait } from '@/stores/waitStore';

export interface ProPartner {
  /** 함께 쓰는 상대. null = 상대가 없거나 아직 모른다 */
  shared: CoupleSummary | null;
  /** 바꾸기. false = 저장 실패 */
  choose: (spaceId: string) => Promise<boolean>;
}

export function useProPartner(): ProPartner {
  const couples = useCoupleStore((s) => s.couples);
  const [spaceId, setSpaceId] = useState<string | null>(null);
  const many = couples.length > 1;

  // 연결이 바뀌면 서버의 «함께 쓰는 상대»도 바뀔 수 있다 → 다시 묻는다
  useEffect(() => {
    if (!many) return undefined;
    let stale = false;
    getProSpace()
      .then((id) => { if (!stale) setSpaceId(id); })
      .catch((error: unknown) => { void logError({ context: 'couple.proSpace', error }); });
    return () => { stale = true; };
  }, [many, couples]);

  const choose = useCallback((id: string) => withWait(async () => {
    try {
      await setProSpace(id);
      setSpaceId(id);
      return true;
    } catch (error) {
      void logError({ context: 'couple.setProSpace', error });
      return false;
    }
  }), []);

  return { shared: many ? couples.find((c) => c.spaceId === spaceId) ?? null : couples[0] ?? null, choose };
}
