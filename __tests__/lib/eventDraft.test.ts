/** eventDraft — 일정 화면 입력값 계산: 처음 값 · 시각 맞추기 · 반복 요일 · 회차 고치기 */
import {
  activeWeekdays, draftFromEvent, draftToInput, newDraft, seriesTimes, toggleWeekday, withAllDay, withEnd, withStart,
} from '@/lib/eventDraft';
import { expandRecurrence, splitOccurrenceId } from '@/lib/recurrence';
import type { Event, EventSummary } from '@/types';

/** 2026-12-21(월) 14:10 */
const NOW = new Date(2026, 11, 21, 14, 10);

/** 매주 월·수 07:30–08:00, 12월 7일(월)에 시작한 상대 일정 */
const SERIES = {
  title: '운동', allDay: false, repeatType: 'custom_weekly', repeatWeekdays: [1, 3],
  startAt: new Date(2026, 11, 7, 7, 30), endAt: new Date(2026, 11, 7, 8, 0), location: null, description: null,
} as unknown as Event;

describe('newDraft', () => {
  it('고른 날의 다음 30분부터 한 시간', () => {
    const d = newDraft({ date: '2026-12-26' }, [10], NOW);
    expect(d.startAt).toEqual(new Date(2026, 11, 26, 14, 30));
    expect(d.endAt).toEqual(new Date(2026, 11, 26, 15, 30));
    expect(d.reminders).toEqual([10]);
  });

  it('밤 11시 40분에도 고른 날을 지킨다', () => {
    const d = newDraft({ date: '2026-12-26' }, [], new Date(2026, 11, 21, 23, 40));
    expect(d.startAt).toEqual(new Date(2026, 11, 26, 23, 30));
  });

  it('자연어로 읽은 값(하루 종일·요일 반복)을 채운다', () => {
    const d = newDraft({
      title: '수영', startAt: new Date(2026, 11, 22, 9).toISOString(), allDay: 'true',
      repeatType: 'custom_weekly', repeatWeekdays: '2,4',
    }, [], NOW);
    expect(d).toMatchObject({ title: '수영', allDay: true, repeat: 'weekly', weekdays: [2, 4] });
    expect(d.startAt).toEqual(new Date(2026, 11, 22, 0, 0, 0));
    expect(d.endAt).toEqual(new Date(2026, 11, 22, 23, 59, 59));
  });
});

describe('시각 맞추기', () => {
  const base = newDraft({ startAt: new Date(2026, 11, 26, 19).toISOString(), endAt: new Date(2026, 11, 26, 21).toISOString() }, [], NOW);

  it('시작을 옮기면 길이(2시간)를 지킨다', () => {
    expect(withStart(base, new Date(2026, 11, 27, 10)).endAt).toEqual(new Date(2026, 11, 27, 12));
  });

  it('끝이 시작보다 앞이면 시작을 끝 한 시간 전으로', () => {
    expect(withEnd(base, new Date(2026, 11, 26, 18)).startAt).toEqual(new Date(2026, 11, 26, 17));
  });

  it('하루 종일은 2박 3일도 된다', () => {
    const trip = withEnd(withAllDay(base, true), new Date(2026, 11, 28));
    expect([trip.startAt, trip.endAt]).toEqual([new Date(2026, 11, 26), new Date(2026, 11, 28, 23, 59, 59)]);
  });

  it('하루 종일을 끄면 그날 한 시간짜리로', () => {
    const d = withAllDay(withAllDay(base, true), false, NOW);
    expect([d.startAt, d.endAt]).toEqual([new Date(2026, 11, 26, 14, 30), new Date(2026, 11, 26, 15, 30)]);
  });
});

describe('매주 요일', () => {
  /** 2026-12-26 = 토요일 */
  const weekly = { ...newDraft({ date: '2026-12-26' }, [], NOW), title: ' 데이트 ', repeat: 'weekly' as const };

  it('시작 요일 하나면 weekly', () => {
    expect(draftToInput(weekly)).toMatchObject({ title: '데이트', repeatType: 'weekly' });
    expect(draftToInput(weekly).repeatWeekdays).toBeUndefined();
  });

  it('요일을 더 켜면 custom_weekly', () => {
    expect(draftToInput(toggleWeekday(weekly, 0))).toMatchObject({ repeatType: 'custom_weekly', repeatWeekdays: [0, 6] });
  });

  it('마지막 요일은 끌 수 없다', () => {
    expect(activeWeekdays(toggleWeekday(weekly, 6))).toEqual([6]);
  });
});

describe('반복 회차', () => {
  it('누른 회차의 날짜로 보여 준다', () => {
    const d = draftFromEvent(SERIES, '2026-12-23', [], false);
    expect([d.startAt, d.endAt]).toEqual([new Date(2026, 11, 23, 7, 30), new Date(2026, 11, 23, 8, 0)]);
  });

  it('시각만 바꾸면 첫 회의 날짜는 그대로, 시각만 바뀐다', () => {
    const opened = draftFromEvent(SERIES, '2026-12-23', [], false);
    const edited = withStart(opened, new Date(2026, 11, 23, 9, 0));
    expect(seriesTimes(SERIES.startAt, opened.startAt, edited))
      .toEqual({ startAt: new Date(2026, 11, 7, 9, 0), endAt: new Date(2026, 11, 7, 9, 30) });
  });

  it('수요일 회차를 목요일로 옮기면 첫 회도 하루 뒤, 요일은 월·목', () => {
    const opened = draftFromEvent(SERIES, '2026-12-23', [], false);
    const edited = withStart(opened, new Date(2026, 11, 24, 7, 30));
    expect(edited.weekdays).toEqual([1, 4]);
    expect(seriesTimes(SERIES.startAt, opened.startAt, edited).startAt).toEqual(new Date(2026, 11, 8, 7, 30));
  });

  it('회차 id 의 날짜는 기기 날짜다(아침 9시 전 일정이 하루 앞으로 밀리지 않는다)', () => {
    const list = expandRecurrence(
      { ...SERIES, id: 'abc' } as unknown as EventSummary, new Date(2026, 11, 21), new Date(2026, 11, 27, 23, 59),
    );
    expect(list.map((e) => splitOccurrenceId(e.id))).toEqual([
      { eventId: 'abc', date: '2026-12-21' }, { eventId: 'abc', date: '2026-12-23' },
    ]);
    expect(splitOccurrenceId('abc')).toEqual({ eventId: 'abc', date: null });
  });
});
