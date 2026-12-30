/** 약속 잡기 — 서버로 보내는 값과 오류 구분 */
import { answerPlan, cancelPlan, listPlans, PlanGoneError, PlanLimitError, sendPlan } from '@/services/datePlanService';
import { supa } from '@/services/space/_internals';

jest.mock('@/services/space/_internals', () => ({ supa: { rpc: jest.fn() } }));
const rpc = supa.rpc as jest.Mock;
beforeEach(() => rpc.mockReset());

const draft = { title: ' 영화 ', startAt: new Date(2027, 0, 20), endAt: new Date(2027, 0, 21), allDay: true };

it('청할 때 제목을 다듬고 지역 날짜를 함께 보낸다', async () => {
  rpc.mockResolvedValue({ error: null });
  await sendPlan('s1', draft);
  expect(rpc).toHaveBeenCalledWith('send_couple_date_request', expect.objectContaining({ p_space: 's1', p_title: '영화', p_day: '2027-01-20', p_all_day: true }));
});

it('하루 상한과 다른 실패를 가른다', async () => {
  rpc.mockResolvedValueOnce({ error: { message: 'limit' } }).mockResolvedValueOnce({ error: { message: 'x' } });
  await expect(sendPlan('s1', draft)).rejects.toBeInstanceOf(PlanLimitError);
  await expect(sendPlan('s1', draft)).rejects.not.toBeInstanceOf(PlanLimitError);
});

it('안 된다고 할 때 이유를 싣고, 거둔 약속이면 PlanGoneError', async () => {
  rpc.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: 'gone' } });
  await answerPlan('p1', false, ' 야근 ');
  expect(rpc).toHaveBeenLastCalledWith('answer_couple_date_request', { p_id: 'p1', p_ok: false, p_reason: '야근' });
  await expect(answerPlan('p1', true)).rejects.toBeInstanceOf(PlanGoneError);
});

it('목록의 시각을 Date 로 바꾸고, 거두기는 되었는지를 돌려준다', async () => {
  rpc.mockResolvedValueOnce({ data: [{ id: 'p', mine: true, title: 'a', day: '2027-01-20', start_at: '2027-01-20T00:00:00Z', end_at: '2027-01-21T00:00:00Z', all_day: false, status: 'declined', reason: '야근', event_id: null }], error: null });
  const [p] = await listPlans('s1');
  expect([p?.startAt.toISOString(), p?.reason]).toEqual(['2027-01-20T00:00:00.000Z', '야근']);
  rpc.mockResolvedValueOnce({ data: false, error: null });
  await expect(cancelPlan('p')).resolves.toBe(false);
});

it('하루 종일은 시간대가 달라도 청한 사람이 고른 날로 보인다', async () => {
  // 어느 시간대에서 돌려도 어긋나게 — 이 기기의 자정에서 10시간 뒤를 «그날 0시»로 받는다
  const start = new Date(2027, 0, 9, 10);
  const row = { id: 'p', mine: false, title: 'a', day: '2027-01-09', all_day: true, status: 'pending', reason: null, event_id: null };
  rpc.mockResolvedValueOnce({ data: [{ ...row, start_at: start.toISOString(), end_at: new Date(start.getTime() + 86_399_000).toISOString() }], error: null });
  const [p] = await listPlans('s1');
  expect([p?.startAt, p?.endAt]).toEqual([new Date(2027, 0, 9), new Date(2027, 0, 9, 23, 59, 59)]);
});
