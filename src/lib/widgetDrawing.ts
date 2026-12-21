/**
 * widgetDrawing — 상대가 보낸 가장 새 그림을 위젯에 넘기는 자료와 저장소(2.0 단계 D-2).
 *
 * 일정·날수가 든 위젯 스냅숏(widgetDataService)과 열쇠를 따로 둔다:
 *   - 그림은 앱이 꺼진 채(조용한 푸시) 혼자 바뀐다 — 스냅숏 전체를 다시 만들 자료가 그때는 없다
 *   - 그림은 최대 100KB 남짓이라 일정이 바뀔 때마다 함께 쓰면 낭비다
 * 읽는 쪽 = Android 의 DrawingWidget · iOS 의 targets/widget/DrawingWidget.swift(WidgetDrawing 과 1:1).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Stroke } from './drawing';

/** 🔴 iOS 위젯이 같은 글자를 읽는다(DrawingWidget.swift) — 바꾸면 위젯이 비어 보인다 */
export const WIDGET_DRAWING_KEY = 'synclink.widgetDrawing.v1';

/** 위젯에 뜬 그림 */
export interface WidgetDrawing {
  id: string;
  strokes: Stroke[];
  /** 보낸 사람 이름(상대) */
  name: string;
  /** 보낸 시각 ISO */
  at: string;
}

/** 저장된 그림을 읽는다(없거나 깨졌으면 null) */
export async function readWidgetDrawing(): Promise<WidgetDrawing | null> {
  try {
    const raw = await AsyncStorage.getItem(WIDGET_DRAWING_KEY);
    return raw ? (JSON.parse(raw) as WidgetDrawing) : null;
  } catch {
    return null;
  }
}

/**
 * 그림 옆에 쓰는 시각 — 오늘이면 «15:44», 아니면 «12/20».
 * 위젯은 30분에 한 번쯤만 다시 그려져서 «2분 전» 같은 글은 틀린 채 남는다.
 * @param at  - 보낸 시각 ISO
 * @param now - 그리는 때
 */
export function drawingTime(at: string, now: Date): string {
  const d = new Date(at);
  if (d.toDateString() !== now.toDateString()) return `${d.getMonth() + 1}/${d.getDate()}`;
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}
