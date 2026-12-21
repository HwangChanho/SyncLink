/**
 * 할 일(Android) — 할 일만 크게, 홈 화면에서 바로 체크.
 *
 * 일정은 일부러 넣지 않는다(DaysWidget 을 크게 놓으면 함께 나온다).
 * headless 규칙: 화면 트리·내비게이션이 필요한 것을 import 하지 않는다.
 */
import { FlexWidget, TextWidget } from 'react-native-android-widget';
import { CRAYON } from '@/constants/coupleTheme';
import type { WidgetSnapshot } from '@/services/widgetDataService';
import { TodoRow } from './shared/parts';
import { CALENDAR_URI, FILL_COLUMN, PAPER_STYLE } from './shared/theme';

interface Props {
  snapshot: WidgetSnapshot | null;
  width:    number;
  height:   number;
}

/** 머리줄·여백이 쓰는 높이와 할 일 한 줄 높이 */
const HEADER_HEIGHT = 56;
const ROW_HEIGHT = 38;

export function CheckWidget({ snapshot, height }: Props) {
  const limit = Math.max(1, Math.floor((height - HEADER_HEIGHT) / ROW_HEIGHT));
  const todos = (snapshot?.todos ?? []).slice(0, limit);
  const remaining = Math.max(0, (snapshot?.totals?.todos ?? todos.length) - todos.length);

  return (
    <FlexWidget style={PAPER_STYLE}>
      {/* 머리줄만 캘린더 탭을 연다 — 아래 줄은 체크 전용이라 헷갈리지 않는다 */}
      <FlexWidget
        clickAction="OPEN_URI"
        clickActionData={{ uri: CALENDAR_URI }}
        style={{ width: 'match_parent', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}
      >
        <TextWidget text={snapshot?.text?.todo ?? '할 일'} style={{ fontSize: 14, fontWeight: '700', color: CRAYON.ink }} />
        {remaining > 0 && <TextWidget text={`+${remaining}`} style={{ fontSize: 12, color: CRAYON.inkSub }} />}
      </FlexWidget>

      {todos.length === 0 ? (
        <FlexWidget clickAction="OPEN_URI" clickActionData={{ uri: CALENDAR_URI }} style={{ ...FILL_COLUMN, width: 'match_parent', justifyContent: 'center', alignItems: 'center' }}>
          <TextWidget text={snapshot?.text?.todoEmpty ?? '다 했어요'} style={{ fontSize: 14, color: CRAYON.inkSub }} />
        </FlexWidget>
      ) : (
        todos.map((t) => <TodoRow key={t.id} todo={t} large />)
      )}
    </FlexWidget>
  );
}
