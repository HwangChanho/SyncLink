/**
 * 달력(Android) — 앱의 둘의 캘린더와 같은 한 달: 날짜 · 색 점(코랄 = 나 · 하늘 = 상대) · 오늘 코랄 동그라미.
 *
 * 달력 아래에는 다음 디데이 한 줄과 오늘 일정(남는 줄에 할 일) — 위젯이 낮으면 달력을 지키려고 줄부터 줄인다.
 *
 * 최소 크기 4×3 칸(app.json) — 더 작으면 한 달을 읽을 수 없다.
 * headless 규칙: 화면 트리·내비게이션이 필요한 것을 import 하지 않는다.
 */
import { FlexWidget, TextWidget } from 'react-native-android-widget';
import { CRAYON } from '@/constants/coupleTheme';
import { monthWeeks } from '@/lib/coupleCalendar';
import { readWidgetCouple } from '@/lib/widgetCouple';
import type { WidgetSnapshot } from '@/services/widgetDataService';
import { DaysNumber, EventRow, FillText, Heart, TodoRow } from './shared/parts';
import { CALENDAR_URI, FILL_COLUMN, FILL_ROW, PAPER_STYLE, WIDGET_FONT, toLocalDateKey } from './shared/theme';

interface Props {
  snapshot: WidgetSnapshot | null;
  width:    number;
  height:   number;
}

const DAYS_PER_WEEK = 7;
/** 달력이 쓰는 높이(dp) — 위아래 여백·달 이름·요일 줄을 더한 것과 한 주의 높이 */
const MONTH_TOP_HEIGHT = 73;
const WEEK_HEIGHT = 27;
/** 아래 목록의 구분선(여백 포함)과 한 줄 높이 — 줄은 더 높은 «할 일»에 맞춘다(기기에서 잰 값 약 27) */
const DIVIDER_HEIGHT = 13;
const ROW_HEIGHT = 28;
/** 오늘 목록은 넉넉한 높이에서도 이만큼만 — 달력이 주인공이다 */
const MAX_TODAY_ROWS = 4;

export function CalendarWidget({ snapshot, height }: Props) {
  const now = new Date();
  const todayKey = toLocalDateKey(now);
  const locale = snapshot?.text?.locale ?? 'ko';
  const couple = snapshot?.couple ? readWidgetCouple(snapshot.couple, now) : null;
  const days = couple?.days ?? null;
  const milestone = couple?.milestone ?? null;

  // 앱 캘린더와 같은 요일 이름(일요일부터 — 1970-01-04 가 일요일)
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'narrow' });
  const month = new Intl.DateTimeFormat(locale, { month: 'long' }).format(now);

  // 날짜 → 색 점(같은 사람 일정이 여럿이어도 점 하나)
  const dots = new Map<string, Set<string>>();
  for (const e of snapshot?.events ?? []) {
    dots.set(e.dateKey, (dots.get(e.dateKey) ?? new Set<string>()).add(e.color));
  }
  // 달력 아래에 남는 줄 수 — 디데이가 첫 줄, 다음이 오늘 일정, 그래도 남으면 할 일
  const weeks = monthWeeks(now.getFullYear(), now.getMonth());
  const rows = Math.max(0, Math.floor((height - MONTH_TOP_HEIGHT - weeks.length * WEEK_HEIGHT - DIVIDER_HEIGHT) / ROW_HEIGHT));
  const showMilestone = milestone != null && rows > 0;
  const todayRows = Math.min(MAX_TODAY_ROWS, rows - (showMilestone ? 1 : 0));
  const events = (snapshot?.events ?? []).filter((e) => e.dateKey === todayKey).slice(0, todayRows);
  const todos = (snapshot?.todos ?? []).slice(0, todayRows - events.length);

  const milestones = new Set((snapshot?.couple?.milestones ?? []).map((m) => m.date));

  return (
    <FlexWidget clickAction="OPEN_URI" clickActionData={{ uri: CALENDAR_URI }} style={PAPER_STYLE}>
      <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}>
        <TextWidget text={month} style={{ fontFamily: WIDGET_FONT, fontSize: 22, color: CRAYON.ink }} />
        {days != null && (
          <FlexWidget style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Heart marginHorizontal={4} />
            <DaysNumber n={days} template={snapshot?.text?.days ?? '{n}일'} size={22} />
          </FlexWidget>
        )}
      </FlexWidget>

      <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', marginBottom: 2 }}>
        {Array.from({ length: DAYS_PER_WEEK }, (_, i) => (
          <FlexWidget key={`h${i}`} style={{ ...FILL_ROW, alignItems: 'center' }}>
            <TextWidget text={weekday.format(new Date(1970, 0, 4 + i))} style={{ fontSize: 10, color: CRAYON.inkSub }} />
          </FlexWidget>
        ))}
      </FlexWidget>

      {weeks.map((week, wi) => (
        <FlexWidget key={`w${wi}`} style={{ ...FILL_COLUMN, width: 'match_parent', flexDirection: 'row' }}>
          {Array.from({ length: DAYS_PER_WEEK }, (_, ci) => {
            const key = week[ci] ?? null;
            if (key == null) return <FlexWidget key={`e${ci}`} style={FILL_ROW} />;
            const isToday = key === todayKey;
            const isMilestone = milestones.has(key);
            return (
              <FlexWidget key={key} style={{ ...FILL_ROW, flexDirection: 'column', alignItems: 'center' }}>
                <FlexWidget
                  style={{
                    width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center',
                    ...(isToday ? { borderWidth: 2, borderColor: CRAYON.coral } : {}),
                  }}
                >
                  <TextWidget
                    text={String(Number(key.slice(8, 10)))}
                    allowFontScaling={false}
                    style={{ fontSize: 11, fontWeight: isMilestone ? '700' : '400', color: isMilestone ? CRAYON.coral : CRAYON.ink }}
                  />
                </FlexWidget>
                <FlexWidget style={{ flexDirection: 'row', height: 5 }}>
                  {[...(dots.get(key) ?? [])].map((color) => (
                    <FlexWidget
                      key={color}
                      style={{ width: 5, height: 5, borderRadius: 3, backgroundColor: color, marginHorizontal: 1 }}
                    />
                  ))}
                </FlexWidget>
              </FlexWidget>
            );
          })}
        </FlexWidget>
      ))}

      {(showMilestone || events.length + todos.length > 0) && (
        <FlexWidget style={{ width: 'match_parent', height: 1, backgroundColor: CRAYON.divider, marginVertical: 6 }} />
      )}
      {showMilestone && (
        <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
          <Heart size={12} marginHorizontal={2} />
          <FillText text={milestone} style={{ fontSize: 13, fontWeight: '700', color: CRAYON.ink, marginLeft: 6 }} />
        </FlexWidget>
      )}
      {events.map((e) => <EventRow key={e.id} event={e} party={false} />)}
      {todos.map((t) => <TodoRow key={t.id} todo={t} />)}
    </FlexWidget>
  );
}
