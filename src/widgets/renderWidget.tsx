/**
 * renderWidget — 놓인 위젯 하나를 지금 자료로 그린다(Android).
 *
 * 부르는 곳이 둘이라 한 곳에 둔다: OS 가 깨웠을 때(widgetTaskHandler)와 앱이 자료를 바꿨을 때(updateAndroidWidget).
 * 네트워크가 아니라 휴대폰에 적어 둔 자료만 읽는다 — 화면 없이도 빠르게, 오프라인에서도 그려지게.
 * 🔴 화면 없는 JS 에서도 돌아간다: 내비게이션·화면이 필요한 것을 import 하지 않는다.
 */
import type { ReactElement } from 'react';
import type { WidgetInfo } from 'react-native-android-widget';
import { readWidgetDrawing } from '@/lib/widgetDrawing';
import { readWidgetSnapshot, type WidgetSnapshot } from '@/services/widgetDataService';
import { CalendarWidget } from './CalendarWidget';
import { CheckWidget } from './CheckWidget';
import { DaysWidget } from './DaysWidget';
import { DrawingWidget } from './DrawingWidget';

/**
 * app.json 의 위젯 이름 → 그리는 부품.
 * ⚠️ 이름은 app.json 과 글자까지 같아야 한다(이름마다 Java 클래스가 만들어진다).
 *    `SyncLinkWidget` 은 처음부터 있던 이름이라 그대로 둔다 — 바꾸면 이미 놓인 위젯이 모두 깨진다.
 */
const NAME_TO_COMPONENT = {
  SyncLinkWidget:         DaysWidget,     // 우리 둘
  SyncLinkCalendarWidget: CalendarWidget, // 달력
  SyncLinkCheckWidget:    CheckWidget,    // 할 일
} as const;

/** 그림 위젯 — 스냅숏이 아니라 그림(widgetDrawing)을 읽는다 */
const DRAWING_WIDGET = 'SyncLinkDrawingWidget';

/**
 * @param info     - 위젯 이름과 크기(dp)
 * @param snapshot - 방금 고친 자료가 있으면(위젯에서 체크) 그것. 없으면 적어 둔 것을 읽는다
 * @returns 그릴 것. 모르는 이름이면 null
 */
export async function renderWidget(info: WidgetInfo, snapshot?: WidgetSnapshot | null): Promise<ReactElement | null> {
  const { widgetName, width, height } = info;
  if (widgetName === DRAWING_WIDGET) {
    const [drawing, stored] = await Promise.all([readWidgetDrawing(), readWidgetSnapshot()]);
    return <DrawingWidget drawing={drawing} text={stored?.text ?? null} width={width} height={height} />;
  }
  const Component = NAME_TO_COMPONENT[widgetName as keyof typeof NAME_TO_COMPONENT];
  if (!Component) return null;
  return <Component snapshot={snapshot === undefined ? await readWidgetSnapshot() : snapshot} width={width} height={height} />;
}
