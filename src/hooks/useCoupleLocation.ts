/**
 * useCoupleLocation — 둘의 위치 공유 상태(홈 카드와 위치 화면이 같이 쓴다).
 *
 * 화면이 보이는 동안: 들어올 때 · 상대 위치가 바뀔 때 · 1분마다 다시 읽는다
 * («3분 전» 글이 흐르고, 상대가 끈 것도 늦어도 1분 안에 사라진다).
 */
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { readDeviceShare, type DeviceShare } from '@/lib/locationShare';
import { getLocations, subscribeToLocations, type SharedLocation } from '@/services/coupleLocationService';

const REFRESH_MS = 60_000;

export interface CoupleLocation {
  mine: SharedLocation;
  partner: SharedLocation;
  /** 이 휴대폰에서 켰으면 그 상태(멈춤 포함) */
  device: DeviceShare | null;
  /** 읽은 때(ms) — «3분 전»의 기준 */
  now: number;
}

/**
 * @param spaceId - 커플 공간
 * @returns value = null 이면 아직 못 읽음 · failed = 읽기 실패
 */
export function useCoupleLocation(spaceId: string): { value: CoupleLocation | null; failed: boolean; reload: () => Promise<void> } {
  const [value, setValue] = useState<CoupleLocation | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    try {
      const [both, device] = await Promise.all([getLocations(spaceId), readDeviceShare()]);
      setValue({ ...both, device, now: Date.now() });
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [spaceId]);

  useFocusEffect(useCallback(() => {
    void reload();
    const unsubscribe = subscribeToLocations(spaceId, () => { void reload(); });
    const timer = setInterval(() => { void reload(); }, REFRESH_MS);
    return () => { unsubscribe(); clearInterval(timer); };
  }, [spaceId, reload]));

  return { value, failed, reload };
}
