/** 위젯 자료 묶음 — 색은 누가 넣었는지로, 할 일은 오늘까지인 것만. */
import { buildSnapshot } from '@/services/widgetDataService';
import { CRAYON } from '@/constants/coupleTheme';
import type { WidgetText } from '@/lib/widgetCouple';
import type { EventSummary } from '@/types/event';
import type { TodoSummary } from '@/types/todo';

const NOW = new Date(2026, 11, 21, 10);
const TEXT = { locale: 'ko', days: '{n}일' } as WidgetText;

const event = (id: string, isOwn: boolean) => ({
  id, title: id, startAt: new Date(2026, 11, 21, 19), endAt: new Date(2026, 11, 21, 20),
  allDay: false, color: '#4A6CF7', isOwn, ownerNickname: isOwn ? null : '도윤',
}) as unknown as EventSummary;
const todo = (id: string, day: number) => ({
  id, title: id, isCompleted: false, dueDate: new Date(2026, 11, day, 9),
}) as unknown as TodoSummary;

describe('buildSnapshot', () => {
  it('일정 색은 옛 일정 색이 아니라 코랄(나)·하늘(상대)', () => {
    const { events } = buildSnapshot([event('mine', true), event('theirs', false)], [], null, TEXT, NOW);
    expect(Object.fromEntries(events.map((e) => [e.id, e.color]))).toEqual({ mine: CRAYON.coral, theirs: CRAYON.sky });
  });

  it('할 일은 오늘까지인 것만, 지난 것은 overdue', () => {
    const { todos, totals } = buildSnapshot([], [todo('late', 20), todo('today', 21), todo('later', 22)], null, TEXT, NOW);
    expect(todos.map((t) => [t.id, t.overdue])).toEqual([['late', true], ['today', false]]);
    expect(totals.todos).toBe(2);
  });
});
