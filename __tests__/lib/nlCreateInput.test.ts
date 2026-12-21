/**
 * nlCreateInput — 말로 넣은 일정의 저장 입력(한 건·여러 건 공용).
 * 핵심: 2.0 은 늘 둘의 캘린더 — 커플 공간이 있으면 묻지 않고 공유한다(12-21, 넣어도 상대에게 안 보이던 결함).
 */
import { buildCreateInput } from '@/lib/nlCreateInput';
import type { NLParseResult } from '@/types';

/** 확신도까지 채운 파싱 값 */
const field = <T,>(value: T) => ({ value, confidence: 'high' as const });
/** 파싱 결과 한 건 */
const parsed = (p: Record<string, unknown>) => ({ parsed: p, confidence: 'high', source: 'ai' }) as unknown as NLParseResult;
const OPTS = { untitledLabel: '제목 없음', coupleSpaceId: 'couple-1' };
const START = new Date(2026, 11, 24, 19, 0);

it('커플 공간이 있으면 바로 공유한다', () => {
  const input = buildCreateInput(parsed({ title: field('성수동 저녁'), startAt: field(START) }), OPTS);
  expect(input.shareToSpaceIds).toEqual(['couple-1']);
});

it('커플 공간이 없으면 나만 본다', () => {
  const input = buildCreateInput(parsed({ title: field('성수동 저녁'), startAt: field(START) }), { ...OPTS, coupleSpaceId: null });
  expect(input).not.toHaveProperty('shareToSpaceIds');
});

it('끝 시각이 없으면 한 시간 뒤로', () => {
  const input = buildCreateInput(parsed({ title: field('성수동 저녁'), startAt: field(START) }), OPTS);
  expect(input.endAt.getTime() - input.startAt.getTime()).toBe(60 * 60 * 1000);
});

it('제목이 없으면 원문을 25자까지, 그것도 없으면 «제목 없음»', () => {
  const long = '나는 직장인이고 회사다녀 9시부터 6시까지야 그리고 주말에는 쉬어';
  expect(buildCreateInput(parsed({}), { ...OPTS, fallbackTitle: long }).title).toBe(`${long.slice(0, 25)}…`);
  expect(buildCreateInput(parsed({}), OPTS).title).toBe('제목 없음');
});

it('요일이 빈 «요일별 반복»은 매주로 낮춘다(캘린더에서 사라지던 것)', () => {
  const input = buildCreateInput(parsed({ title: field('회의'), startAt: field(START), repeatType: field('custom_weekly'), weeklyDays: field([]) }), OPTS);
  expect(input.repeatType).toBe('weekly');
  expect(input).not.toHaveProperty('repeatWeekdays');
});
