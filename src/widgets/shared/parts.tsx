/**
 * Android 위젯 공용 조각 — 날수·질문·일정 줄·할 일 줄.
 * 시안 = docs/design/couple-2.0/mock-widget.png. iOS 는 targets/widget/SyncLinkWidget.swift 가 같은 모양을 그린다.
 */
import type { ComponentProps } from 'react';
import { FlexWidget, SvgWidget, TextWidget } from 'react-native-android-widget';
import { CRAYON } from '@/constants/coupleTheme';
import type { WidgetQuestion } from '@/lib/widgetCouple';
import type { WidgetEvent, WidgetTodo } from '@/services/widgetDataService';
import { FILL_COLUMN, FILL_ROW, PARTY_SUB, QUESTION_URI, WIDGET_ACTION_TOGGLE_TODO, WIDGET_FONT } from './theme';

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

/** 하트 — 글자 «♥»는 Android 가 빨간 이모지로 바꿔 그려 앱의 코랄과 어긋난다 → 그림으로 */
const HEART_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 22">
<path d="M12 21 C5 15.5 1 11.5 1 6.8 C1 3.4 3.6 1 6.7 1 C8.9 1 10.9 2.2 12 4.2 C13.1 2.2 15.1 1 17.3 1 C20.4 1 23 3.4 23 6.8 C23 11.5 19 15.5 12 21 Z" fill="${CRAYON.coral}"/></svg>`;

export function Heart({ size = 11, marginHorizontal = 0 }: { size?: number; marginHorizontal?: number }) {
  return <SvgWidget svg={HEART_SVG} style={{ width: size, height: size, marginLeft: marginHorizontal, marginRight: marginHorizontal }} />;
}

/** 가로 줄에서 남는 폭을 채우는 한 줄 글 — 넘치면 «…» */
export function FillText({ text, style }: { text: string; style: NonNullable<ComponentProps<typeof TextWidget>['style']> }) {
  return (
    <FlexWidget style={FILL_ROW}>
      <TextWidget text={text} maxLines={1} truncate="END" style={style} />
    </FlexWidget>
  );
}

/** «지우 ♥ 도윤» — 하트만 그림으로 바꾼다. 하트가 없으면 글 그대로 */
function Names({ names }: { names: string }) {
  const [mine = '', partner] = names.split('♥');
  const style = { fontSize: 13, color: CRAYON.inkSub };
  if (partner === undefined) return <TextWidget text={names} maxLines={1} truncate="END" style={style} />;
  return (
    <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center' }}>
      <TextWidget text={mine.trim()} maxLines={1} truncate="END" style={style} />
      <Heart marginHorizontal={5} />
      <FillText text={partner.trim()} style={style} />
    </FlexWidget>
  );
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

/** 이름 · 큰 날수 · 다음 기념일. 사귄 날이 없으면 숫자 자리에 «사귄 날 정하기». 기념일 당일(party)이면 하트와 «오늘은 ○○!»이 앞에 크게 */
export function DaysBlock({ names, days, milestone, party, template, pickDate }: {
  names: string; days: number | null; milestone: string | null; party: boolean; template: string; pickDate: string;
}) {
  if (party && milestone != null) {
    return (
      <FlexWidget style={{ width: 'match_parent', flexDirection: 'column', justifyContent: 'center' }}>
        <FlexWidget style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
          <Heart size={16} />
          <Heart size={24} marginHorizontal={4} />
          <Heart size={16} />
        </FlexWidget>
        <TextWidget text={milestone} maxLines={2} truncate="END" style={{ fontSize: 18, fontWeight: '700', color: CRAYON.ink }} />
        {days != null && <DaysNumber n={days} template={template} size={28} />}
      </FlexWidget>
    );
  }
  return (
    <FlexWidget style={{ width: 'match_parent', flexDirection: 'column', justifyContent: 'center' }}>
      <Names names={names} />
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
export function QuestionBlock({ question, party }: { question: WidgetQuestion; party: boolean }) {
  return (
    <FlexWidget clickAction="OPEN_URI" clickActionData={{ uri: QUESTION_URI }} style={{ width: 'match_parent', flexDirection: 'column', justifyContent: 'center' }}>
      <SvgWidget svg={ENVELOPE_SVG} style={{ width: 52, height: 36, marginBottom: 6 }} />
      <TextWidget text={question.title} maxLines={1} truncate="END" style={{ fontSize: 13, fontWeight: '700', color: CRAYON.ink }} />
      <TextWidget text={question.line} maxLines={1} truncate="END" style={{ fontSize: 12, color: party ? PARTY_SUB : CRAYON.inkSub }} />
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

/** 일정 한 줄 — 이름표(코랄 = 나 · 하늘 = 상대, 달력의 점과 같은 색) · 시간 · 제목. 이름을 모르는 옛 자료는 색 점만 */
export function EventRow({ event, party }: { event: WidgetEvent; party: boolean }) {
  return (
    <FlexWidget style={{ width: 'match_parent', flexDirection: 'row', alignItems: 'center', marginBottom: 4 }}>
      {event.who ? (
        <FlexWidget style={{ backgroundColor: event.color, borderRadius: 7, paddingHorizontal: 6, paddingVertical: 1, marginRight: 6 }}>
          <TextWidget text={event.who} maxLines={1} style={{ fontSize: 11, fontWeight: '700', color: CRAYON.ink }} />
        </FlexWidget>
      ) : (
        <FlexWidget style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: event.color, marginRight: 8, marginLeft: 4 }} />
      )}
      {!!event.startTime && (
        <TextWidget text={event.startTime} style={{ fontSize: 12, color: party ? PARTY_SUB : CRAYON.inkSub, marginRight: 6 }} />
      )}
      <FillText text={event.title} style={{ fontSize: 13, color: CRAYON.ink }} />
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
      <FillText text={todo.title} style={{ fontSize: large ? 15 : 13, color: todo.done ? CRAYON.inkSub : CRAYON.ink }} />
    </FlexWidget>
  );
}
