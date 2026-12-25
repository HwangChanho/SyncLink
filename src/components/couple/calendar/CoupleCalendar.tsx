/**
 * CoupleCalendar — 둘의 캘린더 «데이터 연결»(2.0 · LEAD 12-21 «달 한 장 + 자연어 입력»). 그리기는 CoupleCalendarView.
 *
 * - 칸의 점: 그날 일정·안 끝난 할 일을 누가 넣었나(나 = 코랄 · 상대 = 하늘). 일정은 isOwn, 할 일은 userId 로 가른다
 *   (홈 «오늘» 카드와 같은 규칙).
 * - 칸의 사진: 그날 사진 한 장 · 칸의 기념일: 100일 단위·주년·직접 넣은 것(milestonesInMonth).
 * - 날짜 카드: «+ 일정» → 일정 만들기(그날로) · «+ 할 일» → 작은 시트(제목만, 커플 공간에 공유) ·
 *   일정 줄 → 상세 · 할 일 줄 → 완료/되돌리기.
 * - 화면 아래: 자연어 입력창(계획서 «AI 자연어 일정 입력은 캘린더 일부로 남김»).
 * 옛 캘린더의 주·일 보기, 끌어 옮기기, 분류 필터, 검색은 12-21 LEAD 결정으로 빠졌다(git 기록에 있다).
 */
import { useCallback, useMemo, useState } from 'react';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { PartnerTag } from '@/components/couple/PartnerTag';
import { NLInputBar } from '@/components/nl/NLInputBar';
import { CRAYON_PALETTE } from '@/constants/coupleTheme';
import { useCoupleCalendar } from '@/hooks/useCoupleCalendar';
import { milestoneLabel, monthWeeks, shiftMonth } from '@/lib/coupleCalendar';
import { formatLocalDate, parseLocalDate } from '@/lib/coupleDays';
import { milestonesInMonth } from '@/lib/coupleMilestones';
import { useAutoMilestones } from '@/stores/milestonePrefsStore';
import type { CoupleSummary } from '@/services/coupleService';
import { useAuthStore } from '@/stores/authStore';
import { useEventStore } from '@/stores/eventStore';
import { useTodoStore } from '@/stores/todoStore';
import { CoupleCalendarView } from './CoupleCalendarView';
import type { DayItem } from './DayCard';
import { QuickTodoSheet } from './QuickTodoSheet';

export function CoupleCalendar({ couple }: { couple: CoupleSummary }) {
  const { t, i18n } = useTranslation();
  const myId = useAuthStore((s) => s.user?.id ?? null);

  // 보는 달 · 고른 날 — 처음은 오늘
  const todayKey = formatLocalDate(new Date());
  const [ym, setYm] = useState(() => ({ year: new Date().getFullYear(), month0: new Date().getMonth() }));
  const [selectedKey, setSelectedKey] = useState(todayKey);

  const { anniversaries, covers, reload } = useCoupleCalendar(couple.spaceId, ym.year, ym.month0);
  const auto = useAutoMilestones(couple.spaceId);
  const eventsByDate = useEventStore((s) => s.eventsByDate);
  const todos = useTodoStore((s) => s.todos);
  const toggleTodo = useTodoStore((s) => s.toggleTodo);
  const addTodo = useTodoStore((s) => s.addTodo);

  const weeks = useMemo(() => monthWeeks(ym.year, ym.month0), [ym]);

  // 기념일 — 날짜 → 짧은 이름
  const marks = useMemo(() => {
    const raw = milestonesInMonth(couple.startedOn, anniversaries, ym.year, ym.month0, auto);
    return Object.fromEntries(Object.entries(raw).map(([k, m]) => [k, milestoneLabel(m, t)]));
  }, [couple.startedOn, anniversaries, ym, auto, t]);

  /** 할 일의 날짜 키(시간 있는 마감이면 그 시각의 날) */
  const todoKey = (td: { dueDate: Date | null; dueAt: Date | null }) => {
    const d = td.dueDate ?? td.dueAt;
    return d ? formatLocalDate(d) : null;
  };

  // 칸의 점 — 이 달 날짜마다 나/상대가 넣은 것이 있나
  const dots = useMemo(() => {
    const out: Record<string, { me: boolean; partner: boolean }> = {};
    const mark = (key: string, mine: boolean) => {
      const cur = out[key] ?? { me: false, partner: false };
      if (mine) cur.me = true; else cur.partner = true;
      out[key] = cur;
    };
    for (const week of weeks) {
      for (const key of week) {
        if (key == null) continue;
        for (const e of eventsByDate[key] ?? []) mark(key, e.isOwn);
      }
    }
    for (const td of todos) {
      const key = todoKey(td);
      if (key && !td.isCompleted && key.startsWith(`${ym.year}-${String(ym.month0 + 1).padStart(2, '0')}`)) {
        mark(key, td.userId === myId);
      }
    }
    return out;
  }, [weeks, eventsByDate, todos, myId, ym]);

  // 고른 날 카드 — 종일 일정 → 시간순 일정 → 할 일(완료 포함)
  const dayItems = useMemo<DayItem[]>(() => {
    const timeFmt = new Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit', hour12: false });
    const events = [...(eventsByDate[selectedKey] ?? [])]
      .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.startAt.getTime() - b.startAt.getTime())
      .map((e): DayItem => ({
        key: `e:${e.id}`, time: e.allDay ? null : timeFmt.format(e.startAt), title: e.title,
        mine: e.isOwn, eventId: e.id, todoId: null, done: false,
      }));
    const dayTodos = todos
      .filter((td) => todoKey(td) === selectedKey)
      .map((td): DayItem => ({
        key: `t:${td.id}`, time: td.dueAt ? timeFmt.format(td.dueAt) : null, title: td.title,
        mine: td.userId === myId, eventId: null, todoId: td.id, done: td.isCompleted,
      }));
    return [...events, ...dayTodos];
  }, [eventsByDate, todos, selectedKey, myId, i18n.language]);

  const monthTitle = new Intl.DateTimeFormat(i18n.language, { year: 'numeric', month: 'long' })
    .format(new Date(ym.year, ym.month0, 1));
  const selectedDate = parseLocalDate(selectedKey) ?? new Date();
  const dayTitle = new Intl.DateTimeFormat(i18n.language, { month: 'long', day: 'numeric', weekday: 'short' })
    .format(selectedDate);

  /** 달 옮기기 — 이번 달이면 오늘, 아니면 그달 1일을 고른다 */
  const move = useCallback((delta: number) => {
    const next = shiftMonth(ym.year, ym.month0, delta);
    const now = new Date();
    const isThisMonth = next.year === now.getFullYear() && next.month0 === now.getMonth();
    setYm(next);
    setSelectedKey(isThisMonth ? formatLocalDate(now) : formatLocalDate(new Date(next.year, next.month0, 1)));
  }, [ym]);

  // «+ 할 일» 시트
  const [todoSheet, setTodoSheet] = useState(false);
  const saveTodo = useCallback(async (title: string) => {
    // 커플 공간에 공유해야 상대 캘린더에도 보인다
    const created = await addTodo({
      title, contentType: 'todo', dueDate: parseLocalDate(selectedKey) ?? new Date(), spaceId: couple.spaceId,
    });
    return created != null;
  }, [addTodo, selectedKey, couple.spaceId]);

  return (
    <>
      <CoupleCalendarView
        monthTitle={monthTitle}
        who={<PartnerTag />}
        onPrev={() => move(-1)}
        onNext={() => move(1)}
        grid={{ weeks, todayKey, selectedKey, dots, covers, marks, onSelect: setSelectedKey }}
        day={{
          title: dayTitle,
          mark: marks[selectedKey] ?? null,
          items: dayItems,
          onAddEvent: () => router.push({ pathname: '/event/create', params: { date: selectedKey } }),
          onAddTodo: () => setTodoSheet(true),
          onOpenEvent: (id) => router.push(`/event/${id}`),
          onToggleTodo: (id) => { void toggleTodo(id); },
        }}
        bottom={<NLInputBar palette={CRAYON_PALETTE} onEventCreated={reload} />}
      />
      <QuickTodoSheet
        visible={todoSheet}
        dateLabel={dayTitle}
        onClose={() => setTodoSheet(false)}
        onSave={saveTodo}
      />
    </>
  );
}
