/** 일정 바꾸기 동의(111)·부르기(112) — 서버로 보내는 값과 오류 구분 */
import { answerEventChange, askEventChange, listEventChanges } from '@/services/eventChangeService';
import { callPartner } from '@/services/coupleService';
import { PlanGoneError, PlanLimitError } from '@/services/datePlanService';
import { supa } from '@/services/space/_internals';

jest.mock('@/services/space/_internals', () => ({ supa: { rpc: jest.fn() } }));
const rpc = supa.rpc as jest.Mock;
beforeEach(() => rpc.mockReset());

it('칸이 있으면 바꾸기, 없으면 지우기로 묻는다', async () => {
  rpc.mockResolvedValue({ error: null });
  await askEventChange('s', 'e', { title: 'a' });
  expect(rpc).toHaveBeenLastCalledWith('send_couple_event_change', { p_space: 's', p_event: 'e', p_kind: 'edit', p_patch: { title: 'a' } });
  await askEventChange('s', 'e', null);
  expect(rpc).toHaveBeenLastCalledWith('send_couple_event_change', { p_space: 's', p_event: 'e', p_kind: 'delete', p_patch: {} });
});

it('하루 상한·없어진 일정을 가른다', async () => {
  rpc.mockResolvedValueOnce({ error: { message: 'limit' } }).mockResolvedValueOnce({ error: { message: 'gone' } }).mockResolvedValueOnce({ error: { message: 'gone' } });
  await expect(askEventChange('s', 'e', null)).rejects.toBeInstanceOf(PlanLimitError);
  await expect(askEventChange('s', 'e', null)).rejects.toBeInstanceOf(PlanGoneError);
  await expect(answerEventChange('c', true)).rejects.toBeInstanceOf(PlanGoneError);
});

it('목록의 지금 값을 now 로 옮긴다', async () => {
  rpc.mockResolvedValue({ data: [{ id: 'c', mine: false, kind: 'edit', event_id: 'e', title: 'a', patch: { title: 'b' }, now_values: { title: 'a' }, status: 'pending', reason: null }], error: null });
  await expect(listEventChanges('s')).resolves.toEqual([{ id: 'c', mine: false, kind: 'edit', title: 'a', patch: { title: 'b' }, now: { title: 'a' }, status: 'pending', reason: null }]);
});

it('부르면 남은 초를 돌려준다', async () => {
  rpc.mockResolvedValue({ data: [{ sent: false, wait_seconds: 17 }], error: null });
  await expect(callPartner('s')).resolves.toBe(17);
  rpc.mockResolvedValue({ data: null, error: { message: 'not_member' } });
  await expect(callPartner('s')).rejects.toThrow('not_member');
});
