/**
 * space/crud — 공간 만들기. 2.0 에서는 커플 시작(coupleService)만 쓴다.
 */

import { getCurrentUserId } from '@/lib/supabase';
import { logError } from '@/lib/errorLogger';
import { getMemberColor } from '@/constants/colors';
import type { Space, CreateSpaceInput, SpaceRow, SpaceMemberRow, UserRow } from '@/types';
import { supa, generateCode, serializeSupabaseError, toSpaceMember, toSpace } from './_internals';

/** Create new Space — owner 자동 가입 (golden-angle color index 0). */
export async function createSpace(input: CreateSpaceInput): Promise<Space> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('로그인이 필요합니다.');

  const inviteCode = generateCode();

  const { data: spaceRow, error: spaceError } = await supa
    .from('spaces')
    .insert({
      name: input.name,
      type: input.type,
      invite_code: inviteCode,
      cover_image_url: input.coverImageUrl ?? null,
      created_by: userId,
    })
    .select()
    .single() as { data: SpaceRow | null; error: Error | null };

  if (spaceError || !spaceRow) {
    void logError({
      context: 'space.create.insert',
      error:   spaceError ?? new Error('Space INSERT returned no row'),
      userId,
      details: {
        step:           'spaces.insert',
        input,
        // Build-87 진단 — 실제 보낸 invite_code 값과 길이 (CHECK 위반 시 어떤
        // 값이 거부됐는지). 클라/번들 캐시 추적용.
        inviteCode,
        inviteCodeLength: inviteCode.length,
        supabaseError:  serializeSupabaseError(spaceError),
      },
    });
    throw spaceError ?? new Error('Space 생성에 실패했습니다.');
  }

  const ownerColor = getMemberColor(0);
  const { data: memberRow, error: memberError } = await supa
    .from('space_members')
    .insert({ space_id: spaceRow.id, user_id: userId, role: 'owner', color: ownerColor })
    .select()
    .single() as { data: SpaceMemberRow | null; error: Error | null };

  if (memberError || !memberRow) {
    void logError({
      context: 'space.create.member',
      error:   memberError ?? new Error('space_members INSERT returned no row'),
      userId,
      details: { step: 'space_members.insert', spaceId: spaceRow.id, supabaseError: serializeSupabaseError(memberError) },
    });
    throw memberError ?? new Error('멤버 추가에 실패했습니다.');
  }

  const { data: userRow, error: userError } = await supa
    .from('users').select('*').eq('id', userId).single() as { data: UserRow | null; error: Error | null };

  if (userError || !userRow) {
    void logError({
      context: 'space.create.user-fetch',
      error:   userError ?? new Error('users SELECT returned no row'),
      userId,
      details: { step: 'users.select', supabaseError: serializeSupabaseError(userError) },
    });
    throw userError ?? new Error('사용자 정보를 가져오지 못했습니다.');
  }

  return toSpace(spaceRow, [toSpaceMember(memberRow, userRow)]);
}
