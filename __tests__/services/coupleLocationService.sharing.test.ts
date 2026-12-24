/** 켜 둔 공간 읽기 — «모름»과 «다 꺼짐»을 가르는지. 섞이면 2.0 에서 켜 둔 공유가 영영 꺼진다 */
import { getCurrentUserId } from '@/lib/supabase';
import { listSharingSpaces } from '@/services/coupleLocationService';

const mockRows = jest.fn();
jest.mock('@/lib/supabase', () => ({
  getCurrentUserId: jest.fn(),
  supabase: { from: () => ({ select: () => ({ eq: () => mockRows() }) }) },
}));

it('누구인지 모르면(망 끊김) 빈 목록이 아니라 던진다', async () => {
  (getCurrentUserId as jest.Mock).mockResolvedValue(null);
  await expect(listSharingSpaces()).rejects.toThrow('not_authenticated');
});

it('서버가 답했을 때만 목록을 준다', async () => {
  (getCurrentUserId as jest.Mock).mockResolvedValue('me');
  mockRows.mockResolvedValueOnce({ data: [{ space_id: 's' }], error: null }).mockResolvedValueOnce({ data: null, error: new Error('x') });
  expect(await listSharingSpaces()).toEqual(['s']);
  await expect(listSharingSpaces()).rejects.toThrow('x');
});
