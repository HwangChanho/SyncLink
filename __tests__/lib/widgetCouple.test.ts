/**
 * 위젯에 넘기는 «둘» 자료 — 앱이 꺼진 동안 날짜가 바뀌어도 날수·기념일·질문이 맞아야 한다.
 */
import i18n, { initI18n } from '@/lib/i18n';
import { buildWidgetCouple, buildWidgetText, readWidgetCouple } from '@/lib/widgetCouple';
import type { CoupleQuestionState } from '@/lib/coupleQuestionDay';
import type { CoupleSummary } from '@/services/coupleService';

const NOW = new Date(2026, 11, 21, 23, 30);
const at = (month: number, day: number, year = 2026) => new Date(year, month - 1, day, 9);

const COUPLE = {
  spaceId: 's1', inviteCode: 'ABC123', startedOn: '2026-02-11', partner: { nickname: '도윤' },
} as unknown as CoupleSummary;

const question = (over: Partial<CoupleQuestionState>): CoupleQuestionState => ({
  currentQuestionId: 12, meAnswered: false, partnerAnswered: false,
  lastDoneQuestionId: null, lastDoneAt: null, doneCount: 11, nudgeBlock: null, ...over,
});

const build = (couple = COUPLE, state: CoupleQuestionState | null = null) =>
  buildWidgetCouple(couple, '지우', [], state, i18n.t.bind(i18n), NOW);

beforeAll(async () => {
  await initI18n();
  await i18n.changeLanguage('ko');
});

describe('widgetCouple', () => {
  it('날수는 그리는 날 기준으로 센다(사귄 날 = 1일)', () => {
    const data = build();
    expect(data.names).toBe('지우 ♥ 도윤');
    expect(readWidgetCouple(data, NOW).days).toBe(314);
    expect(readWidgetCouple(data, at(12, 22)).days).toBe(315);
  });

  it('기념일은 지나면 다음 것으로 넘어가고, 그날은 «오늘은 …!»', () => {
    const data = build();
    expect(data.milestones.map((m) => m.date)).toEqual(['2027-02-11', '2027-03-17', '2027-06-25']);
    expect(readWidgetCouple(data, NOW).milestone).toBe('1주년까지 D-52');
    expect(readWidgetCouple(data, at(2, 11, 2027)).milestone).toBe('오늘은 1주년!');
    // 축하 모습은 당일에만
    expect([at(2, 10, 2027), at(2, 11, 2027), at(2, 12, 2027)].map((d) => readWidgetCouple(data, d).party)).toEqual([false, true, false]);
    expect(readWidgetCouple(data, at(2, 12, 2027)).milestone).toBe('400일까지 D-33');
  });

  it('둘 다 답한 날에는 열린 질문, 자정이 지나면 새 질문', () => {
    const data = build(COUPLE, question({ lastDoneQuestionId: 11, lastDoneAt: at(12, 21).toISOString() }));
    expect(readWidgetCouple(data, NOW).question).toEqual({ title: '오늘의 질문 #11', line: '둘 다 답했어요' });
    expect(readWidgetCouple(data, at(12, 22)).question).toEqual({ title: '오늘의 질문 #12', line: '내 차례예요' });
  });

  it('상대가 아직 없으면 «?», 사귄 날이 없으면 날수·기념일 없음', () => {
    const data = build({ ...COUPLE, partner: null, startedOn: null }, question({ meAnswered: true }));
    expect(data.names).toBe('지우 ♥ ?');
    expect(readWidgetCouple(data, NOW)).toEqual({
      days: null, milestone: null, party: false, question: { title: '오늘의 질문 #12', line: '둘이 되면 열려요' },
    });
  });

  it('날수 틀은 네 언어 모두 숫자 자리를 남긴다', async () => {
    for (const locale of ['ko', 'en', 'ja', 'zh']) {
      await i18n.changeLanguage(locale);
      expect(buildWidgetText(i18n.t.bind(i18n), locale).days).toContain('{n}');
    }
    await i18n.changeLanguage('ko');
  });
});
