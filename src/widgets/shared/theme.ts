/**
 * Android 위젯 공용 값과 도우미.
 *
 * 위젯은 화면 트리가 없는 headless JS 에서 그려져 훅(useColors 등)을 쓸 수 없다 —
 * 여기 있는 것은 모두 상수이거나 순수 함수여야 한다. 색은 앱과 같은 크레용 색(CRAYON)을 그대로 쓴다.
 */
import { CRAYON } from '@/constants/coupleTheme';

/** 손글씨 글꼴 — app.json 의 react-native-android-widget `fonts` 가 넣는 파일 이름(확장자 없이) */
export const WIDGET_FONT = 'UriharuWidget';

/** 위젯 바탕(종이 한 장) — 세 위젯이 같이 쓴다 */
export const PAPER_STYLE = {
  height: 'match_parent',
  width: 'match_parent',
  flexDirection: 'column',
  backgroundColor: CRAYON.paper,
  padding: 14,
  borderRadius: 20,
} as const;

/** 기념일 당일의 바탕 — 버터색 */
export const PARTY_STYLE = { ...PAPER_STYLE, backgroundColor: CRAYON.highlight } as const;
/** 버터 바탕 위 보조 글자 — inkSub 는 흐려서 진하게(iOS partySub 와 같은 값) */
export const PARTY_SUB = '#665C54';

/**
 * 남는 자리를 똑같이 나눠 갖는 칸(가로 줄 안 / 세로 줄 안).
 * 이 라이브러리의 flex 는 Android LinearLayout 의 weight 라서, 폭(높이)을 0 으로 두지 않으면
 * 내용 크기를 먼저 갖고 «남은 자리»만 나눈다 — 달력 칸 폭이 글자마다 어긋난다.
 * 🔴 FlexWidget 에만 준다. TextWidget 은 flex 를 모르고 폭 0 만 받아 글자가 통째로 사라진다 → 글은 FillText(parts.tsx).
 */
export const FILL_ROW = { width: 0, flex: 1 } as const;
export const FILL_COLUMN = { height: 0, flex: 1 } as const;

/**
 * 할 일 체크칸을 눌렀을 때의 동작 이름.
 * 그리는 쪽과 widgetTaskHandler 가 어긋나면 눌러도 조용히 아무 일도 없으므로 한 곳에 둔다.
 */
export const WIDGET_ACTION_TOGGLE_TODO = 'TOGGLE_TODO';

/** 오늘의 질문 탭 주소(app.json scheme) */
export const QUESTION_URI = 'synclink://question';
/** 캘린더 탭 주소 — 할 일도 여기 있다 */
export const CALENDAR_URI = 'synclink://calendar';
/** 그림 그리기 화면 주소 */
export const DRAW_URI = 'synclink://couple/draw';

/** Local-time date key in YYYY-MM-DD form. Mirrors widgetDataService.toDateKey.
 *  Local time (not UTC) because "today" for the user is a wall-clock concept. */
export function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}
