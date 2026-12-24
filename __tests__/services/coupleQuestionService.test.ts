/** 지난 답 — 둘 다 답한 질문만, 내 답과 상대 답을 바꾸지 않고, 번역이 없으면 한국어로 */
import { listOpenedAnswers } from '@/services/coupleQuestionService';

const mockOrder = jest.fn();
jest.mock('@/lib/supabase', () => ({ supabase: {}, getCurrentUserId: async () => 'me' }));
jest.mock('@/services/space/_internals', () => ({
  supa: { from: () => ({ select: () => ({ eq: () => ({ order: mockOrder }) }) }) },
}));

const q = (id: number, en: string | null) => ({ id, body_ko: `질문${id}`, body_en: en, body_ja: null, body_zh: null });

it('둘 다 답한 질문만 최근 것부터', async () => {
  mockOrder.mockResolvedValue({
    data: [
      { user_id: 'me', body: '나만 답함', question: q(3, 'Q3') },
      { user_id: 'you', body: '상대2', question: q(2, 'Q2') },
      { user_id: 'me', body: '나2', question: q(2, 'Q2') },
      { user_id: 'me', body: '나1', question: q(1, null) },
      { user_id: 'you', body: '상대1', question: q(1, null) },
    ],
    error: null,
  });
  expect(await listOpenedAnswers('s', 'en')).toEqual([
    { question: { id: 2, body: 'Q2', bodyLocale: 'en' }, mine: '나2', partner: '상대2' },
    { question: { id: 1, body: '질문1', bodyLocale: 'ko' }, mine: '나1', partner: '상대1' },
  ]);
});
