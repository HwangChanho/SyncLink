/** 여러 날 일정의 줄 · 점 · 이 달 목록 · 며칠 늘리기 · 고른 색 */
import { CRAYON } from '@/constants/coupleTheme';
import { dayDots, gridWeeks, monthEvents, monthWeeks, weekBars } from '@/lib/coupleCalendar';
import { coveredDays, formatLocalDate } from '@/lib/coupleDays';
import { letterCounts, type CoupleLetter } from '@/lib/coupleLetter';
import { eventTint, pickedColor } from '@/lib/eventColor';
import { draftToInput, newDraft, spanDays, withDays } from '@/lib/eventDraft';
import type { EventSummary } from '@/types';

/** 2027년 1월의 일정 하나 */
const ev = (id: string, from: Date, to: Date, more: Partial<EventSummary> = {}): EventSummary => ({
  id, title: id, startAt: from, endAt: to, allDay: true, color: '', isOwn: true, ...more,
});
/** 저장소처럼 걸친 날마다 같은 일정을 넣는다 */
const byDate = (events: EventSummary[]) => {
  const out: Record<string, EventSummary[]> = {};
  for (const e of events) {
    for (let d = new Date(e.startAt.getFullYear(), e.startAt.getMonth(), e.startAt.getDate()); d <= e.endAt; d.setDate(d.getDate() + 1)) {
      (out[formatLocalDate(d)] ??= []).push(e);
    }
  }
  return out;
};
const day = (m: number, d: number) => new Date(2027, m, d);
const end = (m: number, d: number) => new Date(2027, m, d, 23, 59, 59);
const weeks = monthWeeks(2027, 0); // 1월 1일 = 금요일

describe('weekBars', () => {
  it('주를 넘는 일정은 주마다 잘리고 이어지는 쪽은 끝이 아니다', () => {
    const map = byDate([ev('여행', day(0, 8), end(0, 12))]);
    expect(weekBars(weeks[1]!, map)).toEqual([expect.objectContaining({ from: 5, to: 6, starts: true, ends: false, lane: 0 })]);
    expect(weekBars(weeks[2]!, map)).toEqual([expect.objectContaining({ from: 0, to: 2, starts: false, ends: true, lane: 0 })]);
  });

  it('겹치면 다음 줄, 안 겹치면 같은 줄을 다시 쓴다', () => {
    const map = byDate([ev('a', day(0, 3), end(0, 5)), ev('b', day(0, 4), end(0, 6)), ev('c', day(0, 7), end(0, 8))]);
    expect(weekBars(weeks[1]!, map).map((b) => [b.id, b.lane])).toEqual([['a', 0], ['b', 1], ['c', 0]]);
  });

  it('네 겹째는 줄 대신 점', () => {
    const four = ['a', 'b', 'c', 'd'].map((id) => ev(id, day(0, 3), end(0, 5)));
    const map = byDate(four);
    const bars = weekBars(weeks[1]!, map);
    expect(bars).toHaveLength(3);
    expect(dayDots(map['2027-01-04']!, bars, [])).toEqual([CRAYON.coral]);
  });

  it('하루짜리와 자정을 넘긴 밤 약속은 한 칸 줄', () => {
    const map = byDate([ev('하루', day(0, 4), end(0, 4)), ev('밤', new Date(2027, 0, 5, 22), new Date(2027, 0, 6, 1), { allDay: false })]);
    expect(weekBars(weeks[1]!, map).map((b) => [b.id, b.from, b.to, b.lane])).toEqual([['하루', 1, 1, 0], ['밤', 2, 2, 0]]);
  });

  it('같은 날 시작이면 여러 날 일정이 하루짜리보다 위', () => {
    const map = byDate([ev('하루', day(0, 4), end(0, 4)), ev('여행', day(0, 4), end(0, 6))]);
    expect(weekBars(weeks[1]!, map).map((b) => [b.id, b.lane])).toEqual([['여행', 0], ['하루', 1]]);
  });

  it('달이 바뀌는 주에서도 앞 달부터 이어진다', () => {
    const map = byDate([ev('작년부터', new Date(2026, 11, 30), end(0, 2))]);
    expect(weekBars(gridWeeks(2027, 0)[0]!, map)).toEqual([expect.objectContaining({ from: 3, to: 6, starts: true, ends: true })]);
  });
});

describe('weekBars — 할 일', () => {
  const td = (id: string, key: string, tint: string = CRAYON.sky) => ({ id, key, title: id, tint });

  it('상대 할 일도 제목이 적힌 한 칸 줄, 점은 없다', () => {
    const bars = weekBars(weeks[1]!, {}, [td('약속', '2027-01-04'), td('다른 주', '2027-01-14')]);
    expect(bars).toEqual([expect.objectContaining({ title: '약속', from: 1, to: 1, lane: 0, tint: CRAYON.sky, todo: true })]);
    expect(dayDots([], bars, [td('약속', '2027-01-04')])).toEqual([]);
  });

  it('일정이 먼저, 할 일은 그날의 빈 줄에 · 모자라면 점', () => {
    const map = byDate([ev('늦은 여행', day(0, 5), end(0, 8)), ev('하루', day(0, 5), end(0, 5))]);
    const todos = [td('월', '2027-01-04'), td('화1', '2027-01-05'), td('화2', '2027-01-05')];
    const bars = weekBars(weeks[1]!, map, todos);
    expect(bars.map((b) => [b.id, b.lane])).toEqual([['늦은 여행', 0], ['하루', 1], ['월', 0], ['화1', 2]]);
    expect(dayDots(map['2027-01-05']!, bars, todos.slice(1))).toEqual([CRAYON.sky]);
  });
});

describe('monthEvents', () => {
  it('날짜 표시: 하루 · 이어진 날 · 지난달부터 · 다음 달까지', () => {
    const map = byDate([
      ev('하루', day(0, 5), end(0, 5)), ev('여행', day(0, 5), end(0, 8)),
      ev('작년부터', new Date(2026, 11, 30), end(0, 2)), ev('다음달까지', day(0, 30), end(1, 2)),
    ]);
    expect(monthEvents(weeks, map).map((m) => [m.event.id, m.when])).toEqual([
      ['작년부터', '–2'], ['하루', '5'], ['여행', '5–8'], ['다음달까지', '30–'],
    ]);
  });

  it('자주 돌아오는 반복은 한 줄, 매주는 회차마다', () => {
    const daily = Array.from({ length: 31 }, (_, i) => ev(`d::${formatLocalDate(day(0, i + 1))}`, day(0, i + 1), end(0, i + 1)));
    const weekly = [4, 11, 18, 25].map((d) => ev(`w::${formatLocalDate(day(0, d))}`, day(0, d), end(0, d)));
    expect(monthEvents(weeks, byDate([...daily, ...weekly])).map((m) => m.when)).toEqual(['1–31', '4', '11', '18', '25']);
  });
});

describe('며칠 늘리기', () => {
  const NOW = new Date(2027, 0, 1, 10, 10);
  it('끝나는 시각은 두고 날짜만 — 다시 하루로 줄여도 끝이 시작보다 뒤', () => {
    const d = withDays(newDraft({ date: '2027-01-05' }, [], NOW), 3);
    expect(d.endAt).toEqual(new Date(2027, 0, 7, 11, 30));
    expect(spanDays(d)).toBe(3);
    expect(withDays(d, 1).endAt).toEqual(new Date(2027, 0, 5, 11, 30));
  });
  it('하루 종일은 마지막 날 끝까지, 1 아래로는 안 준다', () => {
    const d = withDays(newDraft({ date: '2027-01-30', allDay: 'true' }, [], NOW), 4);
    expect(d.endAt).toEqual(new Date(2027, 1, 2, 23, 59, 59));
    expect(spanDays(withDays(d, 0))).toBe(1);
  });
  it('자정 정각에 끝나면 전날까지', () => {
    expect(coveredDays(day(0, 5), day(0, 7))).toBe(2);
  });
  it('할 일에서 온 값(메모·나만 보기)을 채우고 색을 저장한다', () => {
    const d = newDraft({ date: '2027-01-05', memo: '메모', onlyMe: 'true' }, [], NOW);
    expect(d).toMatchObject({ memo: '메모', onlyMe: true, color: null });
    expect(draftToInput({ ...d, color: '#84B96B' }).color).toBe('#84B96B');
  });
});

describe('eventTint', () => {
  it('목록에 있는 색만 고른 색, 옛 앱의 색은 넣은 사람 색', () => {
    expect(eventTint('#84b96b', true)).toBe('#84B96B');
    expect(pickedColor('#A1887F')).toBeNull();
    expect(eventTint('#A1887F', false)).toBe(CRAYON.sky);
  });
});

describe('letterCounts', () => {
  it('안 연 상대 편지(봉해진 것 포함)와 아직 봉해진 내 편지', () => {
    const now = day(0, 5);
    const l = (mine: boolean, openAt: Date, openedAt: string | null = null) => ({ mine, openAt, openedAt }) as CoupleLetter;
    expect(letterCounts([l(false, day(0, 9)), l(false, day(0, 1)), l(false, day(0, 1), 'x'), l(true, day(0, 9)), l(true, day(0, 1))], now))
      .toEqual({ received: 2, sent: 1 });
  });
});

describe('withDays — 끝 시각이 이른 일정도 누른 만큼 늘어난다', () => {
  it.each([[23, 0, 24], [21, 0, 32], [10, 0, 11]])('%i:0%i 시작', (h, m, end) => {
    const draft = { ...newDraft({ date: '2027-01-05' }, [], new Date(2027, 0, 1, 10, 10)), startAt: new Date(2027, 0, 5, h, m), endAt: new Date(2027, 0, 5, end) };
    expect([2, 3, 1].map((n) => spanDays(withDays(draft, n)))).toEqual([2, 3, 1]);
  });
});
