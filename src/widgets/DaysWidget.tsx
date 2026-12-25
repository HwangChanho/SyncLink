/**
 * 우리 둘(Android) — 함께한 날 · 오늘의 질문. 크게 놓으면 오늘 일정과 할 일까지.
 *
 * 🔴 app.json 의 위젯 이름은 `SyncLinkWidget` 그대로다 — 바꾸면 이미 홈 화면에 놓인 위젯이 모두 깨진다.
 *    (예전에는 «오늘 일정 + 할 일» 위젯이었다. 할 일만 보려면 CheckWidget.)
 * headless 규칙: 화면 트리·내비게이션이 필요한 것을 import 하지 않는다.
 */
import { FlexWidget } from 'react-native-android-widget';
import { CRAYON } from '@/constants/coupleTheme';
import { readWidgetCouple } from '@/lib/widgetCouple';
import type { WidgetSnapshot } from '@/services/widgetDataService';
import { DaysBlock, EventRow, QuestionBlock, StartBlock, TodoRow } from './shared/parts';
import { FILL_COLUMN, FILL_ROW, PAPER_STYLE, PARTY_STYLE, toLocalDateKey } from './shared/theme';

interface Props {
  /** Snapshot loaded by widgetTaskHandler before this component renders. */
  snapshot: WidgetSnapshot | null;
  /** Widget physical size(dp) — used to pick the layout density. */
  width:    number;
  height:   number;
}

/** 이 폭부터 질문 칸을 옆에 둔다 */
const QUESTION_MIN_WIDTH = 230;
/** 이 높이부터 아래에 오늘 목록을 둔다 */
const LIST_MIN_HEIGHT = 200;
/** 위쪽(날수·질문)이 쓰는 높이와 목록 한 줄 높이 — 남는 높이에 몇 줄 들어가나 센다 */
const TOP_HEIGHT = 132;
const ROW_HEIGHT = 26;

export function DaysWidget({ snapshot, width, height }: Props) {
  if (!snapshot?.couple) {
    return (
      <FlexWidget clickAction="OPEN_APP" style={PAPER_STYLE}>
        <StartBlock label={snapshot?.text?.start ?? '시작하기'} />
      </FlexWidget>
    );
  }

  const { couple, text } = snapshot;
  const now = new Date();
  const { days, milestone, party, question } = readWidgetCouple(couple, now);
  const showQuestion = question != null && width >= QUESTION_MIN_WIDTH;

  // 오늘 목록 — 일정 먼저, 남는 줄에 할 일. 작게 놓으면 0줄이라 날수만 나온다
  const rows = height >= LIST_MIN_HEIGHT ? Math.max(0, Math.floor((height - TOP_HEIGHT) / ROW_HEIGHT)) : 0;
  const todayKey = toLocalDateKey(now);
  const events = snapshot.events.filter((e) => e.dateKey === todayKey).slice(0, Math.ceil(rows / 2));
  const todos = snapshot.todos.slice(0, rows - events.length);

  return (
    <FlexWidget clickAction="OPEN_APP" style={party ? PARTY_STYLE : PAPER_STYLE}>
      <FlexWidget style={{ ...FILL_COLUMN, width: 'match_parent', flexDirection: 'row', alignItems: 'center' }}>
        <FlexWidget style={FILL_ROW}>
          <DaysBlock names={couple.names} days={days} milestone={milestone} party={party} template={text.days} pickDate={text.pickDate} />
        </FlexWidget>
        {showQuestion && (
          <FlexWidget style={{ width: 1, height: 72, backgroundColor: CRAYON.divider, marginHorizontal: 12 }} />
        )}
        {showQuestion && (
          <FlexWidget style={FILL_ROW}>
            <QuestionBlock question={question} party={party} />
          </FlexWidget>
        )}
      </FlexWidget>
      {events.length + todos.length > 0 && (
        <FlexWidget style={{ width: 'match_parent', height: 1, backgroundColor: CRAYON.divider, marginVertical: 8 }} />
      )}
      {events.map((e) => <EventRow key={e.id} event={e} party={party} />)}
      {todos.map((t) => <TodoRow key={t.id} todo={t} />)}
    </FlexWidget>
  );
}
