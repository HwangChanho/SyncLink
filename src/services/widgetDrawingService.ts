/**
 * widgetDrawingService — 상대가 보낸 가장 새 그림을 읽어 홈·잠금 화면 위젯에 띄운다(2.0 단계 D-2).
 *
 * 부르는 때:
 *   - 앱이 앞에 올 때·커플이 바뀔 때(useWidgetSync)
 *   - 그림 푸시가 왔을 때 — 앱이 꺼져 있어도 뒤에서 깨어난다(src/lib/drawingPushTask.ts)
 * 위젯에 이미 그 그림이 떠 있으면 아무것도 하지 않는다(iOS 는 하루 위젯 갱신 횟수가 정해져 있다).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { readWidgetDrawing, WIDGET_DRAWING_KEY, type WidgetDrawing } from '@/lib/widgetDrawing';
import { latestDrawingForMe } from './coupleDrawingService';
import { removeIOSAppGroup, updateAndroidWidget, writeIOSAppGroupValue } from './widgetDataService';

/** Android 그림 위젯 이름 — app.json · widgets/renderWidget 과 같아야 한다 */
export const DRAWING_WIDGET_NAME = 'SyncLinkDrawingWidget';

/** 그림을 저장하고 위젯을 다시 그린다. null 이면 비운다 */
async function show(drawing: WidgetDrawing | null): Promise<void> {
  if (drawing) {
    const json = JSON.stringify(drawing);
    await AsyncStorage.setItem(WIDGET_DRAWING_KEY, json);
    if (Platform.OS === 'ios') await writeIOSAppGroupValue(WIDGET_DRAWING_KEY, json);
  } else {
    await AsyncStorage.removeItem(WIDGET_DRAWING_KEY);
    if (Platform.OS === 'ios') await removeIOSAppGroup(WIDGET_DRAWING_KEY);
  }
  if (Platform.OS === 'android') await updateAndroidWidget(DRAWING_WIDGET_NAME);
}

/**
 * 서버의 가장 새 그림을 위젯에 띄운다.
 * @param spaceId     - 커플 공간 id
 * @param partnerName - 그림 아래에 쓸 상대 이름
 * @throws 서버를 못 읽으면(위젯은 그대로 둔다)
 */
export async function refreshWidgetDrawing(spaceId: string, partnerName: string): Promise<void> {
  const [latest, shown] = await Promise.all([latestDrawingForMe(spaceId), readWidgetDrawing()]);
  // 이미 떠 있거나, 원래 없었고 지금도 없다
  if (latest?.id === shown?.id && (!shown || shown.name === partnerName)) return;
  await show(latest && { id: latest.id, strokes: latest.strokes, name: partnerName, at: latest.createdAt });
}

/** 로그아웃·연결 끊김 — 위젯에서 그림을 내린다 */
export async function clearWidgetDrawing(): Promise<void> {
  if (await readWidgetDrawing()) await show(null);
}
