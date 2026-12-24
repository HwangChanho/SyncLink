/**
 * drawingPushTask — 상대가 그림을 보내면 앱이 꺼져 있어도 깨어나 위젯을 새로 그린다(2.0 단계 D-2).
 *
 * 서버(dispatch-notifications)가 보이는 알림과 별도로 «조용한 푸시»를 하나 더 보낸다 → OS 가 이 작업을 뒤에서 부른다.
 * 🔴 앱이 화면 없이 켜질 때도 등록돼 있어야 하므로 index.js 가 라우터보다 먼저 부른다(화면 코드를 끌어오지 않는다).
 * ⚠️ OS 가 늘 깨워 주지는 않는다(iOS 절전 모드·Android Doze, 사용자가 앱을 강제로 끈 경우) —
 *    그때는 앱을 열 때 useWidgetSync 가 맞춘다.
 */
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { readCurrentSpace } from './currentCouple';
import { logError } from './errorLogger';

const TASK = 'couple-drawing-push';
/** iOS 에 돌려주는 결과(expo-notifications 가 이름으로 내보내지 않아 값으로 둔다 — ios/…/NotificationsBackgroundTaskConsumer.swift) */
const RESULT = { noData: 1, newData: 2, failed: 3 } as const;

/** 서버가 함께 보내는 값 */
interface DrawingPush {
  type: 'couple_drawing';
  spaceId: string;
  /** 보낸 사람 이름 */
  name: string;
}

/**
 * 푸시 자료에서 우리가 넣은 값을 꺼낸다.
 * 자리가 플랫폼마다 다르다 — iOS 는 data.body 가 객체, Android 는 data.dataString·data.body 가 JSON 글.
 * @param payload - expo-notifications 가 넘기는 값
 * @returns 그림 푸시가 아니면 null
 */
export function readDrawingPush(payload: unknown): DrawingPush | null {
  const data = (payload as { data?: Record<string, unknown> } | null)?.data;
  for (const raw of [data?.['body'], data?.['dataString'], data]) {
    let value: unknown = raw;
    if (typeof raw === 'string') {
      try { value = JSON.parse(raw); } catch { continue; }
    }
    const push = value as Partial<DrawingPush> | null | undefined;
    if (push?.type === 'couple_drawing' && push.spaceId) {
      return { type: 'couple_drawing', spaceId: push.spaceId, name: push.name ?? '' };
    }
  }
  return null;
}

/** 작업을 정의하고 푸시에 걸어 둔다(네이티브 전용 — index.js 에서 한 번) */
export function registerDrawingPushTask(): void {
  TaskManager.defineTask(TASK, async ({ data }) => {
    const push = readDrawingPush(data);
    if (!push) return RESULT.noData;
    try {
      // 상대가 여럿이면 위젯에는 앱에서 고른 상대의 그림만 띄운다
      const current = await readCurrentSpace();
      if (current && current !== push.spaceId) return RESULT.noData;
      // 서버 연결 코드는 그림이 왔을 때만 불러온다
      const { refreshWidgetDrawing } = await import('@/services/widgetDrawingService');
      await refreshWidgetDrawing(push.spaceId, push.name);
      // iOS 는 이 값을 보고 다음에 또 깨워 줄지 정한다
      return RESULT.newData;
    } catch (error) {
      logError({ context: 'drawing.push_task', error });
      return RESULT.failed;
    }
  });
  Notifications.registerTaskAsync(TASK).catch((error) => logError({ context: 'drawing.push_register', error }));
}
