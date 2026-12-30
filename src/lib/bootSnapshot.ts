/**
 * bootSnapshot — 앱을 켜자마자 보일 «지난번 값»(내 프로필 · 내 연결)을 기기에 둔다.
 *
 * 왜: 켤 때마다 로그인 갱신 → 프로필 → 내 공간 → 공간 정보 → 상대 → 상대 이름을 차례로 서버에 물어
 *     느린 망에서는 첫 화면까지 몇 초가 걸렸다. 지난번 값으로 먼저 그리고, 서버 값은 뒤에서 덮는다.
 * 어디: 로그인 세션과 같은 저장소(네이티브 = 암호화된 SecureStore) — 이메일·상대 이름이 들어 있다.
 * 🔴 로그아웃하면 clearBootSnapshot 으로 지운다. 일정·답·편지 같은 글은 넣지 않는다.
 */
import { sessionStorage } from '@/lib/supabase';
import type { CoupleSummary } from '@/services/coupleService';
import type { UserRow } from '@/types';

/** 모양을 바꾸면 끝 번호를 올린다 — 옛 모양은 읽지 않는다 */
const KEY = 'uriharu-boot-v1';

export interface BootSnapshot {
  user: UserRow;
  /** 지금 보고 있는 연결 */
  couple: CoupleSummary;
  couples: CoupleSummary[];
  waiting: CoupleSummary | null;
}

/** 마지막으로 쓴 글자 — 같은 값을 또 쓰지 않는다(앱으로 돌아올 때마다 다시 읽는다) */
let written: string | null = null;

/** @returns 지난번 값. 없거나 못 읽으면 null(전처럼 서버를 기다린다) */
export async function readBootSnapshot(): Promise<BootSnapshot | null> {
  try {
    const raw = await sessionStorage.getItem(KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<BootSnapshot>;
    return value.user?.id && value.couple?.spaceId && Array.isArray(value.couples) ? value as BootSnapshot : null;
  } catch {
    return null;
  }
}

/** 지금 값을 남긴다. 실패해도 다음에 켤 때 느릴 뿐이다 */
export async function saveBootSnapshot(value: BootSnapshot): Promise<void> {
  const raw = JSON.stringify(value);
  if (raw === written) return;
  written = raw;
  await sessionStorage.setItem(KEY, raw).catch(() => { written = null; });
}

/** 지운다 — 로그아웃·탈퇴·연결 끊김 */
export async function clearBootSnapshot(): Promise<void> {
  written = null;
  await sessionStorage.removeItem(KEY).catch(() => undefined);
}
