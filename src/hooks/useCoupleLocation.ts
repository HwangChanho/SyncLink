/**
 * useCoupleLocation — 둘의 위치 공유 상태(홈 카드와 위치 화면이 같이 쓴다).
 *
 * 화면이 보이는 동안: 들어올 때 · 상대 위치가 바뀔 때 · 1분마다 다시 읽는다
 * («3분 전» 글이 흐르고, 상대가 끈 것도 늦어도 1분 안에 사라진다).
 */
import { useCallback, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useFocusEffect } from 'expo-router';
import { readDeviceShares, type DeviceShare } from '@/lib/locationShare';
import { getLocations, subscribeToLocations, type SharedLocation } from '@/services/coupleLocationService';

const REFRESH_MS = 60_000;
/** 지난번에 누군가 켜 두었나('1'·'0') — 위치 자체는 남기지 않는다 */
const WAS_ON_KEY = '@uriharu/location-on/';

export interface CoupleLocation {
  mine: SharedLocation;
  partner: SharedLocation;
  /** 이 휴대폰에서 이 상대에게 켰으면 그 상태(멈춤 포함) */
  device: DeviceShare | null;
  /** 읽은 때(ms) — «3분 전»의 기준 */
  now: number;
}

/**
 * @param spaceId - 커플 공간
 * @returns value = null 이면 아직 못 읽음 · failed = 읽기 실패
 *          wasOn = 지난번에 켜져 있었나(null = 기억을 읽는 중) — 홈 카드가 늦게 끼어들어 아래를 밀지 않게 자리를 먼저 잡는 데 쓴다
 */
export function useCoupleLocation(spaceId: string): {
  value: CoupleLocation | null; wasOn: boolean | null; failed: boolean; reload: () => Promise<void>;
} {
  const [value, setValue] = useState<CoupleLocation | null>(null);
  const [failed, setFailed] = useState(false);
  const [wasOn, setWasOn] = useState<boolean | null>(null);

  useEffect(() => {
    AsyncStorage.getItem(WAS_ON_KEY + spaceId).then((v) => setWasOn(v === '1')).catch(() => setWasOn(false));
  }, [spaceId]);

  const reload = useCallback(async () => {
    try {
      const [both, devices] = await Promise.all([getLocations(spaceId), readDeviceShares()]);
      setValue({ ...both, device: devices[spaceId] ?? null, now: Date.now() });
      setFailed(false);
      void AsyncStorage.setItem(WAS_ON_KEY + spaceId, both.mine || both.partner ? '1' : '0').catch(() => undefined);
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

  return { value, wasOn, failed, reload };
}
