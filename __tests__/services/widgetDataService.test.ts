/** 위젯 자료 묶음 — 색은 누가 넣었는지로, 할 일은 오늘까지인 것만. */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { buildSnapshot, drainWidgetPendingToggles, WIDGET_PENDING_TOGGLES_KEY as key } from '@/services/widgetDataService';
import { CRAYON } from '@/constants/coupleTheme';
import type { WidgetCouple, WidgetText } from '@/lib/widgetCouple';
import type { EventSummary } from '@/types/event';
import type { TodoSummary } from '@/types/todo';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));

const NOW = new Date(2026, 11, 21, 10);
const TEXT = { locale: 'ko', days: '{n}일', me: '나' } as WidgetText;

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

  it('이름표 — 내 것은 «나», 상대 것은 이름. 이름 없이 들어온 상대 일정은 커플의 상대 이름, 긴 이름은 줄인다', () => {
    const couple = { partner: '도윤' } as WidgetCouple;
    const nameless = { ...event('live', false), ownerNickname: undefined } as unknown as EventSummary;
    const long = { ...event('long', false), ownerNickname: '세상에서제일좋은사람' } as EventSummary;
    const who = (c: WidgetCouple | null) => Object.fromEntries(
      buildSnapshot([event('mine', true), event('theirs', false), nameless, long], [], c, TEXT, NOW).events.map((e) => [e.id, e.who]));
    expect(who(couple)).toEqual({ mine: '나', theirs: '도윤', live: '도윤', long: '세상에서제일…' });
    expect(who(null).live).toBe('');
  });

  it('할 일은 오늘까지인 것만, 지난 것은 overdue', () => {
    const { todos, totals } = buildSnapshot([], [todo('late', 20), todo('today', 21), todo('later', 22)], null, TEXT, NOW);
    expect(todos.map((t) => [t.id, t.overdue])).toEqual([['late', true], ['today', false]]);
    expect(totals.todos).toBe(2);
  });

  it('여러 날 일정은 걸친 날마다 한 줄 — 저장소가 날마다 중복해 줘도 한 번만 편다', () => {
    const trip = { ...event('trip', true), startAt: new Date(2026, 11, 20, 9), endAt: new Date(2026, 11, 22, 18) };
    const { events, totals } = buildSnapshot([trip, trip, trip], [], null, TEXT, NOW);
    // 오늘 것이 맨 앞, 시작 시각은 첫날에만
    expect(events.map((e) => [e.dateKey, e.startTime !== ''])).toEqual([
      ['2026-12-21', false], ['2026-12-20', true], ['2026-12-22', false],
    ]);
    expect(totals.events).toBe(1);
  });
});

describe('drainWidgetPendingToggles', () => {
  const tap = (todoId: string, at = new Date().toISOString()) => ({ todoId, done: true, at });
  const os = Platform.OS;
  beforeAll(() => { Platform.OS = 'android'; });
  afterAll(() => { Platform.OS = os; });
  const put = (list: object[]) => AsyncStorage.setItem(key, JSON.stringify(list));
  const left = async () => (JSON.parse((await AsyncStorage.getItem(key)) ?? '[]') as { todoId: string }[]).map((t) => t.todoId);

  it('실패한 누름은 남기고 성공한 것만 뺀다', async () => {
    await put([tap('ok'), tap('offline')]);
    const applied = await drainWidgetPendingToggles((id) => (id === 'ok' ? Promise.resolve() : Promise.reject(new Error('offline'))));
    expect(applied).toBe(1);
    expect(await left()).toEqual(['offline']);
  });

  it('적는 동안 위젯에서 새로 누른 것을 지우지 않는다', async () => {
    await put([tap('a')]);
    await drainWidgetPendingToggles(async () => { await put([tap('a', '2026-01-01T00:00:00.000Z'), tap('b')]); });
    expect(await left()).toContain('b');
  });

  it('7일이 넘게 실패한 누름은 버린다', async () => {
    await put([tap('old', '2020-01-01T00:00:00.000Z')]);
    await drainWidgetPendingToggles(() => Promise.reject(new Error('gone')));
    expect(await left()).toEqual([]);
  });
});
