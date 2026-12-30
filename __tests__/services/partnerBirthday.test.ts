/** 상대 생일 — 보는 사람에 맞춘 이름, 다시 고르면 하나만 남는 것 */
interface Row { id: string; space_id: string; title: string; date: string; repeat_yearly: boolean; created_by: string; partner_birthday: boolean }
let mockRows: Row[] = [];
let mockMe = { id: 'me', nickname: '하늘' };
let mockPartner: { nickname: string | null } | null = null;

jest.mock('@/lib/i18n', () => ({ __esModule: true, default: { t: (k: string, p?: { name: string }) => (k === 'couple.a_birthday' ? `${p?.name} 생일` : k === 'couple.me' ? '나' : '상대') } }));
jest.mock('@/lib/supabase', () => ({ getCurrentUserId: jest.fn(async () => mockMe.id) }));
jest.mock('@/stores/authStore', () => ({ useAuthStore: { getState: () => ({ user: mockMe }) } }));
jest.mock('@/stores/coupleStore', () => ({ useCoupleStore: { getState: () => ({ couple: { spaceId: 's1', partner: mockPartner }, couples: [] }) } }));
jest.mock('@/services/space/_internals', () => ({
  supa: { from: () => ({
    select: () => ({ in: () => ({ order: async () => ({ data: mockRows, error: null }) }) }),
    insert: (r: Omit<Row, 'id'>) => ({ select: () => ({ single: async () => {
      const id = `n${mockRows.length}${r.date}`;
      mockRows = [...mockRows, { ...r, id }];
      return { data: { id }, error: null };
    } }) }),
    update: (change: Partial<Row>) => ({ eq: (_: string, id: string) => ({ select: async () => {
      mockRows = mockRows.map((r) => (r.id === id ? { ...r, ...change } : r));
      return { data: [{ id }], error: null };
    } }) }),
    delete: () => ({ eq: (_: string, id: string) => ({ select: async () => {
      mockRows = mockRows.filter((r) => r.id !== id);
      return { data: [{ id }], error: null };
    } }) }),
  }) },
}));

import { listCoupleAnniversaries, setPartnerBirthday } from '@/services/coupleAnniversaryService';

beforeEach(() => { mockRows = []; mockMe = { id: 'me', nickname: '하늘' }; mockPartner = null; });

it('연결 전에 넣은 생일이 연결 뒤 두 사람에게 알맞은 이름으로 보인다', async () => {
  await setPartnerBirthday('s1', '1998-03-05');
  expect((await listCoupleAnniversaries('s1'))[0]).toMatchObject({ title: '상대 생일', repeatYearly: true, partnerBirthday: true });
  mockPartner = { nickname: '바다' };
  expect((await listCoupleAnniversaries('s1'))[0]?.title).toBe('바다 생일');
  mockMe = { id: 'you', nickname: '바다' };
  mockPartner = { nickname: '하늘' };
  expect((await listCoupleAnniversaries('s1'))[0]?.title).toBe('바다 생일');
});

it('다시 고르면 하나만 남고, 상대가 넣은 것은 건드리지 않는다', async () => {
  mockRows = [{ id: 'theirs', space_id: 's1', title: '하늘 생일', date: '1997-01-02', repeat_yearly: true, created_by: 'you', partner_birthday: true }];
  await setPartnerBirthday('s1', '1998-03-05');
  await setPartnerBirthday('s1', '1998-03-06');
  await setPartnerBirthday('s1', '1998-03-06');
  expect(mockRows.map((r) => [r.created_by, r.date])).toEqual([['you', '1997-01-02'], ['me', '1998-03-06']]);
});
