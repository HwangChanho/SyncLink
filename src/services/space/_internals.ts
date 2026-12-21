/**
 * space/_internals — supa client wrapper + private helpers shared by all
 * space domain modules. Phase 2.3 분할 (spaceService.ts 1,039줄 → 도메인별
 * 모듈화). _ 접두어로 internal-only 임을 표시 — 모듈 외부 import 금지.
 *
 * Database 의 `Relationships` 필드 누락 (TS2769 회피) 도 한 곳에서 cast.
 */

import { getRandomBytes } from 'expo-crypto';
import { supabase } from '@/lib/supabase';
import type { Space, SpaceMember, SpaceRow, SpaceMemberRow, MemberProfileRow } from '@/types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const supa = supabase as any;

/** Supabase error 를 logError 에 넘기기 좋은 형태로 직렬화. */
export function serializeSupabaseError(err: unknown): Record<string, unknown> | null {
  if (!err || typeof err !== 'object') return null;
  const e = err as Record<string, unknown>;
  return { message: e.message, code: e.code, hint: e.hint, details: e.details };
}

/**
 * Generate a random 6-character invite code.
 *
 * 길이 6 은 DB CHECK 제약 (`invite_code ~ '^[A-Z0-9]{6}$'`, migration 001)
 * 와 동기화 — 8 자였을 때 23514 위반으로 Space 생성이 전부 실패. char set
 * 은 모호 문자 (O/0/I/1) 제외 시 32 종 → 32^6 ≈ 10.7억 코드 공간으로 충분.
 *
 * char set 이 [A-Z0-9] 의 부분집합이라 CHECK 제약과 호환 (O/0/I/1 도
 * regex 통과지만 사용자 가독성 위해 의도적으로 제외).
 *
 * 2026-10-13: Math.random(예측 가능) → expo-crypto 암호학적 난수.
 * 256 은 32 의 배수라 `byte % 32` 에 치우침이 없다(문자 집합 크기를 바꾸면 이 성질을 다시 확인할 것).
 */
export function generateCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (const byte of getRandomBytes(6)) {
    code += chars[byte % chars.length];
  }
  return code;
}

/**
 * DB row → 도메인 타입 매핑들.
 * toSpaceMember 의 userRow 는 공개 프로필 열(id·nickname·avatar_url)만 쓴다 — users 전체 행도, member_profiles 뷰 행도 받는다.
 */
export function toSpaceMember(memberRow: SpaceMemberRow, userRow: MemberProfileRow): SpaceMember {
  return {
    userId: memberRow.user_id,
    nickname: userRow.nickname,
    avatarUrl: userRow.avatar_url,
    role: memberRow.role,
    color: memberRow.color,
    joinedAt: new Date(memberRow.joined_at),
  };
}

export function toSpace(spaceRow: SpaceRow, members: SpaceMember[]): Space {
  return {
    id: spaceRow.id,
    name: spaceRow.name,
    type: spaceRow.type,
    inviteCode: spaceRow.invite_code,
    coverImageUrl: spaceRow.cover_image_url,
    createdBy: spaceRow.created_by,
    members,
    dDayCount: null,
    createdAt: new Date(spaceRow.created_at),
    updatedAt: new Date(spaceRow.updated_at),
  };
}
