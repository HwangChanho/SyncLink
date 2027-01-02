/**
 * widgetCouple — 홈 화면·잠금 화면 위젯에 넘길 «둘» 자료를 만들고 읽는다(시안 docs/design/couple-2.0/mock-widget.png).
 *
 * 위젯은 앱이 꺼진 동안에도 날짜가 바뀐다. 그래서 «오늘 312일»처럼 굳은 글이 아니라
 * 사귄 날·다음 기념일 날짜를 넘기고, 날수·D-N 은 위젯이 그릴 때 센다
 * (Android = 아래 readWidgetCouple · iOS = targets/widget/SyncLinkWidget.swift 의 CoupleToday, 규칙이 같아야 한다).
 */
import type { TFunction } from 'i18next';
import type { CoupleSummary } from '@/services/coupleService';
import { daysTogether, formatLocalDate, parseLocalDate } from './coupleDays';
import { milestoneLabel } from './coupleCalendar';
import { ALL_AUTO, homeMilestone, nextMilestone, type AutoMilestones, type Milestone, type MilestoneAnniversary } from './coupleMilestones';
import { pickQuestionView, type CoupleQuestionState } from './coupleQuestionDay';
import { questionCardText } from './coupleQuestionText';
import { dDayFromToday } from './relativeDate';

/** 미리 넘기는 기념일 수 — 앱을 한동안 안 열어도 다음 것이 이어진다 */
const MILESTONES_AHEAD = 3;

/** 질문 칸의 글 두 줄 */
export interface WidgetQuestion {
  title: string;
  line: string;
}

/** 위젯이 그리는 «둘» 자료(iOS Swift 의 WidgetCouple 과 1:1) */
export interface WidgetCouple {
  /** 어느 상대의 자료인가 — 상대를 바꿨을 때 앞 상대의 질문을 이어 쓰지 않으려고(위젯은 읽지 않는다) */
  spaceId: string;
  /** «지우 ♥ 도윤» */
  names: string;
  /** 상대 이름(일정 이름표). 상대가 아직 없으면 null */
  partner: string | null;
  /** 사귄 날 'YYYY-MM-DD' — 아직 안 정했으면 null */
  startedOn: string | null;
  /** 다가오는 기념일(가까운 순, 고정한 것은 맨 앞). until = «1주년까지» · today = «오늘은 1주년!» */
  milestones: { date: string; until: string; today: string }[];
  /** 질문 상태. dateKey 날에는 today, 그 뒤에는 later(자정이 지나면 새 질문이 열린다) */
  question: { dateKey: string; today: WidgetQuestion; later: WidgetQuestion } | null;
}

/** 위젯의 고정 글(앱 언어) */
export interface WidgetText {
  /** 날짜·요일 표기에 쓰는 언어 */
  locale: string;
  /** 날수 틀 — «{n}일» */
  days: string;
  /** 내 일정의 이름표 — «나» */
  me: string;
  todo: string;
  todoEmpty: string;
  /** 커플이 아직 없을 때 */
  start: string;
  /** 사귄 날을 아직 안 정했을 때 */
  pickDate: string;
  /** 그림 위젯 — 받은 그림이 없을 때 */
  draw: string;
  /** 그림 위젯 — 받은 그림 옆 */
  reply: string;
}

/** 다음 날 0시 */
function nextDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
}

/**
 * 위젯 고정 글을 앱 언어로 만든다.
 * @param t      - 번역 함수
 * @param locale - 앱 언어
 */
export function buildWidgetText(t: TFunction, locale: string): WidgetText {
  return {
    locale,
    days: t('couple.h_days', { n: '{n}' }),
    me: t('couple.me'),
    todo: t('couple.c_todo'),
    todoEmpty: t('couple.w_todo_empty'),
    start: t('couple.demo_start'),
    pickDate: t('couple.h_set_date'),
    draw: t('couple.d_first'),
    reply: t('couple.d_reply'),
  };
}

/**
 * 커플·기념일·질문 상태를 위젯 자료로 바꾼다.
 *
 * @param couple        - 내 커플
 * @param myName        - 내 이름(비면 «나»)
 * @param anniversaries - 직접 넣은 기념일(못 읽었으면 빈 배열 — 100일·주년만 나온다)
 * @param question      - 질문 상태(아직 못 읽었으면 null)
 * @param t             - 번역 함수
 * @param now           - 지금(시험용 주입)
 * @param auto          - 저절로 세는 기념일 중 켠 것(기본 = 전부)
 * @param pin           - 고정한 디데이 열쇠. 지난 날(D+N)은 위젯이 못 세므로 가까운 기념일로 대신한다
 */
export function buildWidgetCouple(
  couple: CoupleSummary,
  myName: string | null | undefined,
  anniversaries: readonly MilestoneAnniversary[],
  question: CoupleQuestionState | null,
  t: TFunction,
  now: Date = new Date(),
  auto: AutoMilestones = ALL_AUTO,
  pin: string | null = null,
): WidgetCouple {
  const partnerName = couple.partner ? (couple.partner.nickname || t('couple.q_partner_default')) : null;

  const milestones: WidgetCouple['milestones'] = [];
  const add = (m: Milestone | null) => {
    if (!m || m.daysLeft < 0 || milestones.some((x) => x.date === m.date)) return;
    const label = milestoneLabel(m, t);
    milestones.push({ date: m.date, until: t('couple.h_until', { label }), today: t('couple.h_today_is', { label }) });
  };
  // 1. 맨 앞 = 홈에 보일 것(고정한 것). 오늘이 다른 기념일이면 그것 다음에, 내일부터 보일 고정한 것
  add(homeMilestone(couple.startedOn, anniversaries, now, auto, pin));
  add(homeMilestone(couple.startedOn, anniversaries, nextDay(now), auto, pin));
  // 2. 가까운 순 — 고정한 날보다 앞의 기념일도 달력 위젯과 그날의 축하에 쓰인다
  let cursor = now;
  for (let i = 0; i < MILESTONES_AHEAD; i++) {
    const m = nextMilestone(couple.startedOn, anniversaries, cursor, auto);
    const date = m && parseLocalDate(m.date);
    if (!date) break;
    add(m);
    cursor = nextDay(date);
  }

  return {
    spaceId: couple.spaceId,
    names: `${myName || t('couple.me')} ♥ ${partnerName ?? '?'}`,
    partner: partnerName,
    startedOn: couple.startedOn,
    milestones,
    question: question && {
      dateKey: formatLocalDate(now),
      today: questionCardText(pickQuestionView(question, now), partnerName, t),
      later: questionCardText(pickQuestionView(question, nextDay(now)), partnerName, t),
    },
  };
}

/**
 * 위젯이 그리는 순간의 값(Android 위젯용).
 *
 * @param couple - 저장된 자료
 * @param now    - 그리는 시각
 * @returns 날수(사귄 날이 없으면 null) · 기념일 한 줄 · 오늘이 기념일인가(위젯이 축하 모습으로 바뀐다) · 질문 두 줄
 */
export function readWidgetCouple(
  couple: WidgetCouple,
  now: Date,
): { days: number | null; milestone: string | null; party: boolean; question: WidgetQuestion | null } {
  const todayKey = formatLocalDate(now);
  // 오늘인 것이 고정한 것보다 먼저다
  const next = couple.milestones.find((m) => m.date === todayKey) ?? couple.milestones.find((m) => m.date >= todayKey);
  const nextDate = next && parseLocalDate(next.date);
  const left = nextDate ? dDayFromToday(nextDate, now) : 0;
  return {
    days: couple.startedOn ? daysTogether(couple.startedOn, now) : null,
    milestone: next ? (left === 0 ? next.today : `${next.until} D-${left}`) : null,
    party: next != null && left === 0,
    question: couple.question && (todayKey > couple.question.dateKey ? couple.question.later : couple.question.today),
  };
}
