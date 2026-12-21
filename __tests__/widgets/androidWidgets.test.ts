/**
 * Android 위젯 — 앱이 자료를 바꾸면 놓인 위젯이 바로 다시 그려지는지, 글이 화면에서 사라지지 않는지.
 * 둘 다 기기에 놓아 보기 전에는 안 보이던 결함이다(12-21): 갱신 호출이 조용히 실패했고, 제목은 폭 0 으로 그려졌다.
 */
jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
/** 라이브러리 대신 — 홈 화면에 위젯이 하나씩 놓여 있는 것처럼 renderWidget 을 부른다 */
const mockDrawn: Record<string, unknown> = {};
jest.mock('react-native-android-widget', () => ({
  FlexWidget: 'FlexWidget', TextWidget: 'TextWidget', SvgWidget: 'SvgWidget',
  requestWidgetUpdate: async ({ widgetName, renderWidget }: { widgetName: string; renderWidget: (i: object) => Promise<unknown> }) => {
    mockDrawn[widgetName] = await renderWidget({ widgetName, width: 320, height: 320 });
  },
}));

import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { ReactElement } from 'react';
import { SAMPLE_DRAWING } from '@/lib/drawing';
import type { WidgetCouple, WidgetText } from '@/lib/widgetCouple';
import { WIDGET_DRAWING_KEY } from '@/lib/widgetDrawing';
import { refreshWidgetData, updateAndroidWidget } from '@/services/widgetDataService';
import type { TodoSummary } from '@/types/todo';

interface Text { text: string; width: unknown; flex: unknown }

/** 그린 나무를 끝까지 펼쳐 글만 모은다(부품은 훅 없는 순수 함수라 바로 부를 수 있다) */
function texts(node: unknown): Text[] {
  if (Array.isArray(node)) return node.flatMap(texts);
  if (node == null || typeof node !== 'object') return [];
  const { type, props } = node as ReactElement<{ text?: string; style?: Record<string, unknown>; children?: unknown }>;
  if (typeof type === 'function') return texts((type as (p: unknown) => unknown)(props));
  const own = type === ('TextWidget' as unknown) ? [{ text: props.text ?? '', width: props.style?.width, flex: props.style?.flex }] : [];
  return [...own, ...texts(props.children)];
}

const text: WidgetText = {
  locale: 'ko', days: '{n}일', todo: '할 일', todoEmpty: '다 했어요', start: '시작하기', pickDate: '사귄 날 정하기', draw: '그림 보내기', reply: '답장 그리기',
};
const couple: WidgetCouple = { names: '지우 ♥ 도윤', startedOn: '2026-02-11', milestones: [], question: null };

describe('Android 위젯', () => {
  const original = Platform.OS;
  beforeAll(async () => {
    Platform.OS = 'android';
    // 위젯에는 오늘까지인 할 일만 오른다
    const todo = { id: 't1', title: '케이크 예약', isCompleted: false, dueDate: new Date() } as TodoSummary;
    await refreshWidgetData([], [todo], couple, text);
    await AsyncStorage.setItem(WIDGET_DRAWING_KEY, JSON.stringify({ id: 'd1', strokes: SAMPLE_DRAWING, name: '도윤', at: new Date().toISOString() }));
    await updateAndroidWidget('SyncLinkDrawingWidget');
  });
  afterAll(() => { Platform.OS = original; });

  it('자료를 바꾸면 네 위젯이 모두 새 자료로 다시 그려진다', () => {
    const shown = (name: string) => texts(mockDrawn[name]).map((t) => t.text);
    expect(shown('SyncLinkCheckWidget')).toContain('케이크 예약');
    expect(shown('SyncLinkWidget')).toEqual(expect.arrayContaining(['지우', '도윤', '케이크 예약']));
    expect(shown('SyncLinkCalendarWidget').length).toBeGreaterThan(28);
    expect(shown('SyncLinkDrawingWidget').some((t) => t.startsWith('도윤 · '))).toBe(true);
  });

  it('글에는 폭 0·flex 를 주지 않는다(라이브러리가 flex 를 몰라 글이 사라진다) · 하트 글자도 쓰지 않는다(빨간 이모지가 된다)', () => {
    Object.values(mockDrawn).flatMap(texts).forEach((t) => {
      expect([t.text, t.width, t.flex]).toEqual([t.text, undefined, undefined]);
      expect(t.text).not.toContain('♥');
    });
  });
});
