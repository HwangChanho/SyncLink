/** 기념일 고치기 — 새로 넣고 옛것을 지우는 방식이라, 중간에 실패해도 둘 다 남거나 둘 다 사라지지 않아야 한다 */
const mockRows = new Set<string>();
/** 지우기를 막을 id(남이 넣은 것처럼) */
let mockLocked: string | null = null;

jest.mock('@/lib/supabase', () => ({ getCurrentUserId: jest.fn(async () => 'user-1') }));
jest.mock('@/stores/authStore', () => ({ useAuthStore: { getState: () => ({ user: null }) } }));
jest.mock('@/stores/coupleStore', () => ({ useCoupleStore: { getState: () => ({ couple: null, couples: [] }) } }));
jest.mock('@/services/space/_internals', () => ({
  supa: {
    from: () => ({
      insert: () => ({ select: () => ({ single: async () => { mockRows.add('new'); return { data: { id: 'new' }, error: null }; } }) }),
      delete: () => ({ eq: (_: string, id: string) => ({ select: async () => ({
        data: id !== mockLocked && mockRows.delete(id) ? [{ id }] : [], error: null,
      }) }) }),
    }),
  },
}));

import { updateAnniversary } from '@/services/coupleAnniversaryService';

const item = { id: 'old', spaceId: 's1', createdBy: 'user-1', title: '여행', date: '2026-05-01', repeatYearly: true, partnerBirthday: false };

beforeEach(() => { mockRows.clear(); mockRows.add('old'); mockLocked = null; });

it('고치면 새것만 남는다', async () => {
  await updateAnniversary(item, { ...item, title: '첫 여행' });
  expect([...mockRows]).toEqual(['new']);
});

it('옛것을 못 지우면 새것을 거두고 실패로 알린다', async () => {
  mockLocked = 'old';
  await expect(updateAnniversary(item, { ...item, title: '첫 여행' })).rejects.toThrow();
  expect([...mockRows]).toEqual(['old']);
});
