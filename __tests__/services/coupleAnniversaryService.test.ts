/** 기념일 고치기 — 제자리에서 고쳐 번호가 그대로여야 하고(홈 고정), 0줄이면 실패로 알려야 한다 */
const mockUpdate = jest.fn();
let mockRows: { id: string }[] = [];

jest.mock('@/lib/supabase', () => ({ getCurrentUserId: jest.fn(async () => 'user-1') }));
jest.mock('@/stores/authStore', () => ({ useAuthStore: { getState: () => ({ user: null }) } }));
jest.mock('@/stores/coupleStore', () => ({ useCoupleStore: { getState: () => ({ couple: null, couples: [] }) } }));
jest.mock('@/services/space/_internals', () => ({
  supa: {
    from: () => ({
      update: (row: unknown) => ({ eq: (_: string, id: string) => ({ select: async () => { mockUpdate(id, row); return { data: mockRows, error: null }; } }) }),
    }),
  },
}));

import { updateAnniversary } from '@/services/coupleAnniversaryService';

const item = { id: 'old', spaceId: 's1', createdBy: 'user-1', title: '여행', date: '2026-05-01', repeatYearly: true, icon: 'heart', partnerBirthday: false };

it('같은 번호를 고친다 — 알림 때를 안 주면 그 칸은 건드리지 않는다', async () => {
  mockRows = [{ id: 'old' }];
  await updateAnniversary(item, { title: '첫 여행', date: '2026-05-02', repeatYearly: false, repeatMonthly: true, icon: 'airplane' });
  expect(mockUpdate).toHaveBeenCalledWith('old', {
    title: '첫 여행', date: '2026-05-02', repeat_yearly: false, repeat_monthly: true, icon: 'airplane', partner_birthday: false,
  });
});

it('남이 넣은 것(0줄)이면 실패로 알린다', async () => {
  mockRows = [];
  await expect(updateAnniversary(item, { ...item, icon: 'heart' })).rejects.toThrow();
});
