/**
 * coupleLocationService — 위치 공유의 서버 호출만(2.0 단계 L · 표 083, 함수 095 · 상대마다 따로 097).
 * 위치는 서버 함수로만 올린다 — 동의한 사람 것만 받고, 상대에게 준 기록을 서버가 남긴다(위치정보법).
 */
import { getCurrentUserId, supabase } from '@/lib/supabase';
import type { SharedPoint } from '@/lib/coupleLocation';
import { supa } from './space/_internals';

/** 위치정보 이용약관 — 글이 바뀌면 판(날짜)도 바꾼다. 동의 기록에 이 판이 남는다 */
export const LOCATION_TERMS = { version: '2026-12-24', url: 'https://synclink.pages.dev/location-terms.html' } as const;

/** 한 사람의 공유 상태. null = 안 켬 · point 가 null = 켰지만 아직 첫 위치가 안 옴 */
export type SharedLocation = { point: SharedPoint | null } | null;

/** 위치를 준 내역 하루치 */
export interface LocationHistoryDay {
  /** YYYY-MM-DD */
  day: string;
  /** 받은 사람 이름(탈퇴했으면 null) */
  receiver: string | null;
  times: number;
  firstAt: string;
  lastAt: string;
}

/** 서버 함수 호출 — 오류면 던진다 */
async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supa.rpc(name, args) as { data: T; error: { message?: string } | null };
  if (error) throw new Error(error.message ?? `${name} 실패`);
  return data;
}

/** 둘의 위치. 상대 것은 상대가 켰을 때만 온다(RLS) */
export async function getLocations(spaceId: string): Promise<{ mine: SharedLocation; partner: SharedLocation }> {
  const me = await getCurrentUserId();
  const { data, error } = await supa.from('couple_locations').select('user_id, lat, lng, located_at').eq('space_id', spaceId) as {
    data: { user_id: string; lat: number | null; lng: number | null; located_at: string | null }[] | null; error: Error | null;
  };
  if (error) throw error;
  const read = (mine: boolean): SharedLocation => {
    const row = (data ?? []).find((r) => (r.user_id === me) === mine);
    if (!row) return null;
    const { lat, lng, located_at: at } = row;
    return { point: lat !== null && lng !== null && at !== null ? { lat, lng, at: Date.parse(at) } : null };
  };
  return { mine: read(true), partner: read(false) };
}

/** 켜기 — 약관 동의와 «30일마다 모아서 알림» 별도 동의를 함께 남긴다 */
export function startSharing(spaceId: string, digest: boolean): Promise<void> {
  return rpc('couple_location_start', { p_space: spaceId, p_terms: LOCATION_TERMS.version, p_digest: digest, p_many: true });
}

/**
 * 내가 위치를 켜 둔 공간들
 * @throws 못 읽었거나 누구인지 모를 때 — 망이 끊겨도 id 가 null 이라, 빈 목록으로 답하면 «다 꺼짐»으로 잘못 읽힌다
 */
export async function listSharingSpaces(): Promise<string[]> {
  const me = await getCurrentUserId();
  if (!me) throw new Error('not_authenticated');
  const { data, error } = await supa.from('couple_locations').select('space_id').eq('user_id', me) as {
    data: { space_id: string }[] | null; error: Error | null;
  };
  if (error) throw error;
  return (data ?? []).map((r) => r.space_id);
}

/**
 * 새 위치를 고른 상대들에게 올린다.
 * @param spaceIds - 보낼 상대들과의 공간
 * @returns 그중 아직 켜져 있는 공간 — 빠진 것은 다른 기기에서 껐거나 연결이 끊긴 것
 */
export function putLocation(spaceIds: string[], point: SharedPoint, accuracy: number | null): Promise<string[]> {
  return rpc('couple_location_put_many', { p_spaces: spaceIds, p_lat: point.lat, p_lng: point.lng, p_accuracy: accuracy, p_at: new Date(point.at).toISOString() });
}

/** 그 상대에게 끄기 — 서버의 위치와 그 상대에게 준 내역이 바로 지워진다 */
export function stopSharing(spaceId: string): Promise<void> {
  return rpc('couple_location_stop', { p_space: spaceId });
}

/** 내역을 30일마다 모아서(true) / 보낼 때마다(false) 알림 */
export function setDigest(digest: boolean): Promise<void> {
  return rpc('couple_location_set_digest', { p_digest: digest });
}

/** 내 위치를 준 내역(최근 6개월, 최근 날부터) */
export async function listHistory(): Promise<LocationHistoryDay[]> {
  const rows = await rpc<{ day: string; receiver: string | null; times: number; first_at: string; last_at: string }[]>(
    'couple_location_history', { p_tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
  return rows.map((r) => ({ day: r.day, receiver: r.receiver, times: r.times, firstAt: r.first_at, lastAt: r.last_at }));
}

/**
 * 위치가 바뀌면 알려 준다. 상대가 «끈» 것은 오지 않는다(끄는 순간 그 줄을 볼 권한이 없어진다) → 화면이 1분마다 다시 읽는다.
 * @returns 구독 해제
 */
export function subscribeToLocations(spaceId: string, onChange: () => void): () => void {
  // 같은 이름 채널이 겹치면 크래시가 났던 전례 → 고유 접미사(coupleQuestionService 와 같다)
  const channel = supabase
    .channel(`couple-location:${spaceId}:${Date.now()}-${Math.random().toString(36).slice(2)}`)
    .on(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      'postgres_changes' as any,
      { event: '*', schema: 'public', table: 'couple_locations', filter: `space_id=eq.${spaceId}` },
      () => onChange(),
    )
    .subscribe();
  return () => { void supabase.removeChannel(channel); };
}
