/**
 * Android 위젯 공용 조각 — 날수·질문·일정 줄·할 일 줄.
 * 시안 = docs/design/couple-2.0/mock-widget.png. iOS 는 targets/widget/SyncLinkWidget.swift 가 같은 모양을 그린다.
 */
import { FlexWidget, SvgWidget, TextWidget } from 'react-native-android-widget';
import { CRAYON } from '@/constants/coupleTheme';
import type { WidgetQuestion } from '@/lib/widgetCouple';
import type { WidgetEvent, WidgetTodo } from '@/services/widgetDataService';
import { FILL_COLUMN, FILL_ROW, QUESTION_URI, WIDGET_ACTION_TOGGLE_TODO, WIDGET_FONT } from './theme';

/** 오늘의 질문 봉투 — 앱의 Envelope(CoupleArt)와 같은 그림 */
const ENVELOPE_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 44">
<rect x="1" y="1" width="62" height="42" rx="6" fill="${CRAYON.envelope}" stroke="${CRAYON.ink}" stroke-width="2"/>
<path d="M2 2 H62 L32 26 Z" fill="${CRAYON.envelopeFlap}" stroke="${CRAYON.ink}" stroke-width="2" stroke-linejoin="round"/>
<circle cx="32" cy="25" r="8" fill="${CRAYON.coral}"/></svg>`;

/** 할 일 체크칸 — 늦은 것은 빨간 테두리, 끝낸 것은 코랄로 채운다 */
function checkboxSvg(done: boolean, overdue: boolean): string {
  const line = done ? CRAYON.coral : overdue ? CRAYON.danger : CRAYON.ink;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">
<rect x="3" y="3" width="18" height="18" rx="5" fill="${done ? CRAYON.coral : CRAYON.card}" stroke="${line}" stroke-width="2"/>
${done ? `<path d="M7.5 12.5 L11 16 L17 8.5" fill="none" stroke="${CRAYON.onCoral}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>` : ''}</svg>`;
}

/**
 * 날수 — 틀(«{n}일»·«Day {n}»)의 숫자만 크게, 나머지는 작게 쓴다.
 * alignItems 를 비워 두어야 큰 숫자와 작은 글자의 밑줄이 맞는다(Android LinearLayout 의 기본 동작).
 * @param n        - 날수
 * @param template - 앱 언어의 날수 틀
 * @param size     - 숫자 크기
 */
export function DaysNumber({ n, template, size }: { n: number; template: string; size: number }) {
  // 띄어쓰기는 여백으로 옮긴다 — 글 조각 끝의 빈칸은 폭에 안 잡힐 수 있다
  const [before = '', after = ''] = template.split('{n}');
  const gap = Math.round(size * 0.1);
  const small = { fontFamily: WIDGET_FONT, fontSize: Math.round(size * 0.45), color: CRAYON.ink };
  return (
    <FlexWidget style={{ flexDirection: 'row' }}>
      {before !== '' && <TextWidget text={before.trim()} allowFontScaling={false} style={{ ...small, marginRight: before.endsWith(' ') ? gap : 0 }} />}
      <TextWidget text={String(n)} allowFontScaling={false} style={{ fontFamily: WIDGET_FONT, fontSize: size, color: CRAYON.ink }} />
      {after !== '' && <TextWidget text={after.trim()} allowFontScaling={false} style={{ ...small, marginLeft: after.startsWith(' ') ? gap : 0 }} />}
    </FlexWidget>
  );
}

/** 이름 · 큰 날수 · 다음 기념일. 사귄 날이 없으면 숫자 자리에 «사귄 날 정하기» */
export function DaysBlock({ names, days, milestone, template, pickDate }: {
  names: string; days: number | null; milestone: string | null; template: string; pickDate: string;
}) {
  return (
    <FlexWidget style={{ width: 'match_parent', flexDirection: 'column', justifyContent: 'center' }}>
      <TextWidget text={names} maxLines={1} truncate="END" style={{ fontSize: 13, color: CRAYON.inkSub }} />
      {days != null
        ? <DaysNumber n={days} template={template} size={46} />
        : <TextWidget text={pickDate} style={{ fontSize: 16, fontWeight: '700', color: CRAYON.coral, marginTop: 8 }} />}
      {milestone != null && (
        <TextWidget text={milestone} maxLines={2} truncate="END" style={{ fontSize: 12, color: CRAYON.inkSub }} />
      )}
    </FlexWidget>
  );
}

/** 봉투 + 질문 상태 두 줄. 누르면 질문 탭으로 바로 간다 */
export function QuestionBlock({ question }: { question: WidgetQuestion }) {
  return (
    <FlexWidget clickAction="OPEN_URI" clickActionData={{ uri: QUESTION_URI }} style={{ width: 'match_parent', flexDirection: 'column', justifyContent: 'center' }}>
      <SvgWidget svg={ENVELOPE_SVG} style={{ width: 52, height: 36, marginBottom: 6 }} />
      <TextWidget text={question.title} maxLines={1} truncate="END" style={{ fontSize: 13, fontWeight: '700', color: CRAYON.ink }} />
      <TextWidget text={question.line} maxLines={1} truncate="END" style={{ fontSize: 12, color: CRAYON.inkSub }} />
    </FlexWidget>
  );
}

/** 커플이 아직 없을 때 — 봉투와 «시작하기» */
export function StartBlock({ label }: { label: string }) {
  return (
    <FlexWidget style={{ ...FILL_COLUMN, width: 'match_parent', alignItems: 'center', justifyContent: 'center' }}>
      <SvgWidget svg={ENVELOPE_SVG} style={{ width: 64, height: 44, marginBottom: 8 }} />
      <TextWidget text={label} style={{ fontSize: 14, fontWeight: '700', color: CRAYON.coral }} />
    </FlexWidget>
  );
}

/** 일정 한 줄 — 색 점(코랄 = 나 · 하늘 = 상대) · 시간 · 제목 */
export function EventRow({ event }: { event: WidgetEvent }) {
  return (
    <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
      <FlexWidget style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: event.color, marginRight: 8, marginLeft: 4 }} />
      {!!event.startTime && (
        <TextWidget text={event.startTime} style={{ fontSize: 12, color: CRAYON.inkSub, marginRight: 6 }} />
      )}
      <TextWidget text={event.title} maxLines={1} truncate="END" style={{ ...FILL_ROW, fontSize: 13, color: CRAYON.ink }} />
    </FlexWidget>
  );
}

/**
 * 할 일 한 줄 — 줄 전체가 체크 단추다(작은 네모만 누르게 하면 빗눌러 앱이 열린다).
 * @param large - 할 일 위젯처럼 크게
 */
export function TodoRow({ todo, large = false }: { todo: WidgetTodo; large?: boolean }) {
  const box = large ? 24 : 18;
  return (
    <FlexWidget
      clickAction={WIDGET_ACTION_TOGGLE_TODO}
      clickActionData={{ todoId: todo.id, done: !todo.done }}
      style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', paddingVertical: large ? 7 : 4 }}
    >
      <SvgWidget svg={checkboxSvg(todo.done, todo.overdue)} style={{ width: box, height: box, marginRight: 8 }} />
      <TextWidget
        text={todo.title}
        maxLines={1}
        truncate="END"
        style={{ ...FILL_ROW, fontSize: large ? 15 : 13, color: todo.done ? CRAYON.inkSub : CRAYON.ink }}
      />
    </FlexWidget>
  );
}
