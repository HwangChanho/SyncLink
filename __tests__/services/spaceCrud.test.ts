/**
 * __tests__/services/spaceCrud.test.ts
 *
 * TASK-111: 공간 만들기(space/crud) 유닛 테스트 — 2.0 에서는 커플 시작이 쓴다
 * ISSUE-005 해결
 *
 * 전략:
 *  - @/lib/supabase 전체를 mock → 실제 DB 호출 차단
 *  - getCurrentUserId mock → 인증 상태 제어
 *  - makeChain() 헬퍼: Supabase 쿼리 체인을 thenable + .single() 양쪽 지원
 *    (non-single 쿼리는 chain 자체를 await, single 쿼리는 .single() await)
 *  - 복수 from() 호출은 mockReturnValueOnce 체이닝으로 순서 보장
 *
 * 커버리지:
 *  createSpace          — 정상 흐름 (spaces + space_members INSERT), 미인증
 *  generateCode         — 초대 코드 6자리 + O/0/I/1 제외 문자셋
 *
 * @task TASK-111
 */

// ─── Mock 선언 ────────────────────────────────────────────────────────────────

jest.mock('@/lib/supabase', () => ({
  supabase: {
    from: jest.fn(),
    rpc:  jest.fn(),
  },
  getCurrentUserId: jest.fn(),
}));

// ─── Imports ──────────────────────────────────────────────────────────────────

import { supabase, getCurrentUserId } from '@/lib/supabase';
import { createSpace } from '@/services/space/crud';
import { generateCode } from '@/services/space/_internals';
import type { SpaceRow, SpaceMemberRow, UserRow } from '@/types';

// ─── 헬퍼 ────────────────────────────────────────────────────────────────────

/**
 * Supabase 쿼리 체인 mock 생성.
 *
 * - 모든 builder 메서드(select, eq, order 등)는 this 반환 (체이닝 지원)
 * - chain 자체가 thenable → await chain 시 resolvedValue로 resolve
 * - .single()도 resolvedValue로 resolve (단일 행 쿼리 지원)
 *
 * 사용 예:
 *   (supabase.from as jest.Mock).mockReturnValueOnce(makeChain({ data: rows, error: null }));
 */
function makeChain(resolvedValue: { data: unknown; error: unknown }) {
  const promise = Promise.resolve(resolvedValue);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const chain: any = {
    select: jest.fn().mockReturnThis(),
    insert: jest.fn().mockReturnThis(),
    update: jest.fn().mockReturnThis(),
    delete: jest.fn().mockReturnThis(),
    upsert: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    neq: jest.fn().mockReturnThis(),
    in: jest.fn().mockReturnThis(),
    order: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    // .single() → Promise<resolvedValue>
    single: jest.fn().mockResolvedValue(resolvedValue),
    // chain 자체를 await 할 수 있도록 thenable 처리
    then: promise.then.bind(promise),
    catch: promise.catch.bind(promise),
  };
  return chain;
}

// ─── 픽스처 ───────────────────────────────────────────────────────────────────

const mockSpaceRow: SpaceRow = {
  id: 'space-abc',
  name: 'Test Space',
  type: 'group',
  invite_code: 'ABC123',
  cover_image_url: null,
  created_by: 'user-123',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
  // IDEA-016: invite code lifecycle columns (default = no expiry, no limit)
  invite_code_expires_at: null,
  invite_code_max_uses: null,
  invite_code_uses_count: 0,
};

const mockOwnerMemberRow: SpaceMemberRow = {
  id: 'member-001',
  space_id: 'space-abc',
  user_id: 'user-123',
  role: 'owner',
  color: '#8B5CF6',
  joined_at: new Date(Date.now() - 1000).toISOString(),
};

const mockUserRow: UserRow = {
  id: 'user-123',
  email: 'test@example.com',
  nickname: 'TestUser',
  avatar_url: null,
  push_token: null,
  notification_settings: {
    event_reminders: true,
    partner_changes: true,
    space_invites: true,
    smart_reminders: true,
  },
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
};

// ─── 테스트 스위트 ────────────────────────────────────────────────────────────

describe('space/crud', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // 기본: 인증된 유저
    (getCurrentUserId as jest.Mock).mockResolvedValue('user-123');
  });

  // ══════════════════════════════════════════════════════════════════════════
  // createSpace
  // ══════════════════════════════════════════════════════════════════════════

  describe('createSpace', () => {
    /**
     * createSpace 정상 흐름에서의 from() 호출 순서:
     * 1. from('spaces').insert().select().single()    → spaceRow
     * 2. from('space_members').insert().select().single() → memberRow
     * 3. from('users').select('*').eq('id', userId).single() → userRow
     */
    function setupCreateSpaceMocks(
      spaceResult = { data: mockSpaceRow, error: null },
      memberResult = { data: mockOwnerMemberRow, error: null },
      userResult = { data: mockUserRow, error: null },
    ) {
      (supabase.from as jest.Mock)
        .mockReturnValueOnce(makeChain(spaceResult))
        .mockReturnValueOnce(makeChain(memberResult))
        .mockReturnValueOnce(makeChain(userResult));
    }

    it('정상 흐름: spaces INSERT + space_members INSERT + Space 반환', async () => {
      setupCreateSpaceMocks();

      const result = await createSpace({ name: 'Test Space', type: 'group' });

      // from('spaces'), from('space_members'), from('users') 순서로 3번 호출
      expect(supabase.from).toHaveBeenCalledTimes(3);
      expect(supabase.from).toHaveBeenNthCalledWith(1, 'spaces');
      expect(supabase.from).toHaveBeenNthCalledWith(2, 'space_members');
      expect(supabase.from).toHaveBeenNthCalledWith(3, 'users');

      // 반환된 Space 구조 검증
      expect(result.id).toBe('space-abc');
      expect(result.name).toBe('Test Space');
      expect(result.type).toBe('group');
      expect(result.members).toHaveLength(1);
      expect(result.members[0]?.userId).toBe('user-123');
      expect(result.members[0]?.role).toBe('owner');
    });

    it('invite_code 형식: 8자리, O/0/I/1 제외 문자셋으로 구성됨 (Build 86: DB CHECK 와 동기화 위해 8→6 rollback)', async () => {
      // generateCode()가 생성한 코드를 spaces INSERT에서 캡처
      let capturedInviteCode: string | undefined;
      const spacesChain = makeChain({ data: mockSpaceRow, error: null });
      // insert 호출 시 전달된 인수에서 invite_code 캡처
      spacesChain.insert = jest.fn().mockImplementation((payload: Record<string, unknown>) => {
        capturedInviteCode = payload['invite_code'] as string;
        return spacesChain; // this 유지
      });

      (supabase.from as jest.Mock)
        .mockReturnValueOnce(spacesChain)
        .mockReturnValueOnce(makeChain({ data: mockOwnerMemberRow, error: null }))
        .mockReturnValueOnce(makeChain({ data: mockUserRow, error: null }));

      await createSpace({ name: 'Test', type: 'couple' });

      // 8자리 확인 (Sprint 28 fix: 6→8자리 코드 공간 확장)
      expect(capturedInviteCode).toHaveLength(6);
      // O(오), 0(영), I(아이), 1(일) 제외 확인
      const EXCLUDED_CHARS = /[O0I1]/;
      expect(EXCLUDED_CHARS.test(capturedInviteCode!)).toBe(false);
      // 허용 문자셋만 사용됐는지 확인
      const ALLOWED_CHARS = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]+$/;
      expect(ALLOWED_CHARS.test(capturedInviteCode!)).toBe(true);
    });

    it('미인증: "로그인이 필요합니다." 에러 throw', async () => {
      (getCurrentUserId as jest.Mock).mockResolvedValue(null);

      await expect(createSpace({ name: 'Test', type: 'group' })).rejects.toThrow(
        '로그인이 필요합니다.',
      );
      // DB 호출 없음
      expect(supabase.from).not.toHaveBeenCalled();
    });

    it('spaces INSERT 실패: 에러 throw', async () => {
      (supabase.from as jest.Mock).mockReturnValueOnce(
        makeChain({ data: null, error: new Error('DB 제약 조건 위반') }),
      );

      await expect(createSpace({ name: 'Test', type: 'group' })).rejects.toThrow(
        'DB 제약 조건 위반',
      );
    });

    it('space_members INSERT 실패: "멤버 추가에 실패했습니다." 에러 throw', async () => {
      (supabase.from as jest.Mock)
        .mockReturnValueOnce(makeChain({ data: mockSpaceRow, error: null }))
        .mockReturnValueOnce(makeChain({ data: null, error: new Error('member insert error') }));

      await expect(createSpace({ name: 'Test', type: 'group' })).rejects.toThrow(
        'member insert error',
      );
    });
  });

  // 초대 코드는 DB CHECK(^[A-Z0-9]{6}$)와 길이가 같아야 하고, 헷갈리는 글자(O·0·I·1)는 쓰지 않는다
  it('초대 코드 — 6자리, 헷갈리는 글자 없음', () => {
    for (let i = 0; i < 200; i += 1) expect(generateCode()).toMatch(/^[A-HJ-NP-Z2-9]{6}$/);
  });
});
