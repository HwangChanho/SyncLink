/**
 * CoupleCalendar — 둘의 캘린더 «데이터 연결»(2.0 · LEAD 12-21 «달 한 장 + 자연어 입력»). 그리기는 CoupleCalendarView.
 *
 * - 칸의 줄 = 일정과 안 끝난 할 일(제목 · 할 일은 속 빈 띠) · 칸의 점 = 줄이 모자란 것. 색은 고른 색, 안 골랐으면 넣은 사람 색
 *   (나 = 코랄 · 상대 = 하늘. 일정은 isOwn, 할 일은 userId 로 가른다).
 * - 칸의 사진: 그날 사진 한 장 · 칸의 기념일: 100일 단위·주년·직접 넣은 것(milestonesInMonth).
 * - 날짜 카드: «+ 일정» → 일정 만들기(그날로) · «+ 할 일» → 작은 시트(제목만, 커플 공간에 공유) ·
 *   일정 줄 → 상세 · 할 일 네모 → 완료/되돌리기 · 할 일 글 → 고치기(TodoEditSheet).
 * - 날짜 카드 아래: 이 달 일정·할 일 모두(MonthList).
 * - 달력 위: 일정 바꾸기 요청(ChangeCards) · 볼 것이 남은 약속(PlanCards) · 날짜 카드 «+ 약속» → 그날로 청하기(PlanAskSheet).
 * - 화면 아래: 자연어 입력창(계획서 «AI 자연어 일정 입력은 캘린더 일부로 남김»).
 * 옛 캘린더의 주·일 보기, 끌어 옮기기, 분류 필터, 검색은 12-21 LEAD 결정으로 빠졌다(git 기록에 있다).
 */
import { useCallback, useMemo, useState } from 'react';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { PlanAskSheet } from '@/components/couple/plan/PlanAskSheet';
import { ChangeCards } from '@/components/couple/plan/ChangeCards';
import { PlanCards } from '@/components/couple/plan/PlanCards';
import { PartnerTag } from '@/components/couple/PartnerTag';
import { NLInputBar } from '@/components/nl/NLInputBar';
import { CRAYON_PALETTE } from '@/constants/coupleTheme';
import { useDatePlans } from '@/hooks/useDatePlans';
import { useCoupleCalendar } from '@/hooks/useCoupleCalendar';
import { dayDots, gridWeeks, milestoneLabel, monthEvents, monthWeeks, shiftMonth, weekBars, type GridTodo } from '@/lib/coupleCalendar';
import { formatLocalDate, parseLocalDate } from '@/lib/coupleDays';
import { milestonesInMonth } from '@/lib/coupleMilestones';
import { eventTint } from '@/lib/eventColor';
import { useAutoMilestones } from '@/stores/milestonePrefsStore';
import type { CoupleSummary } from '@/services/coupleService';
import { useAuthStore } from '@/stores/authStore';
import { useEventStore } from '@/stores/eventStore';
import { useTodoStore } from '@/stores/todoStore';
import type { EventSummary, Todo } from '@/types';
import type { CalendarItem } from './CalendarRow';
import { CoupleCalendarView } from './CoupleCalendarView';
import { QuickTodoSheet } from './QuickTodoSheet';
import { TodoEditSheet } from './TodoEditSheet';
import { SHEET_CLOSE_MS } from '@/stores/myNameStore';

/** 할 일의 날짜 키(시간 있는 마감이면 그 시각의 날) */
function todoKey(td: Todo): string | null {
  const d = td.dueDate ?? td.dueAt;
  return d ? formatLocalDate(d) : null;
}

export function CoupleCalendar({ couple }: { couple: CoupleSummary }) {
  const { t, i18n } = useTranslation();
  const myId = useAuthStore((s) => s.user?.id ?? null);

  // 보는 달 · 고른 날 — 처음은 오늘
  const todayKey = formatLocalDate(new Date());
  const [ym, setYm] = useState(() => ({ year: new Date().getFullYear(), month0: new Date().getMonth() }));
  const [selectedKey, setSelectedKey] = useState(todayKey);

  const { anniversaries, covers, loading, reload } = useCoupleCalendar(couple.spaceId, ym.year, ym.month0);
  const auto = useAutoMilestones(couple.spaceId);
  const partnerName = couple.partner ? (couple.partner.nickname || t('couple.q_partner_default')) : null;
  const { plans, reload: reloadPlans } = useDatePlans(partnerName ? couple.spaceId : null);
  /** «+ 약속» 시트 */
  const [asking, setAsking] = useState(false);
  const eventsByDate = useEventStore((s) => s.eventsByDate);
  const todos = useTodoStore((s) => s.todos);
  const toggleTodo = useTodoStore((s) => s.toggleTodo);
  const addTodo = useTodoStore((s) => s.addTodo);
  const editShared = useTodoStore((s) => s.editShared);
  const removeShared = useTodoStore((s) => s.removeShared);

  /** 그릴 주(앞뒤 달 날짜까지) · 이 달 'YYYY-MM' */
  const weeks = useMemo(() => gridWeeks(ym.year, ym.month0), [ym]);
  const month = formatLocalDate(new Date(ym.year, ym.month0, 1)).slice(0, 7);

  // 기념일 — 날짜 → 짧은 이름(앞뒤 달 칸까지)
  const marks = useMemo(() => {
    const raw = [-1, 0, 1].flatMap((delta) => {
      const at = shiftMonth(ym.year, ym.month0, delta);
      return Object.entries(milestonesInMonth(couple.startedOn, anniversaries, at.year, at.month0, auto));
    });
    return Object.fromEntries(raw.map(([k, m]) => [k, milestoneLabel(m, t)]));
  }, [couple.startedOn, anniversaries, ym, auto, t]);

  // 날짜가 있는 할 일 — 날짜 순. 줄·점은 앞뒤 달 칸까지, 아래 목록은 이 달만
  const datedTodos = useMemo(() => todos
    .flatMap((td) => { const key = todoKey(td); return key ? [{ key, td }] : []; })
    .sort((x, y) => x.key.localeCompare(y.key)), [todos]);
  const monthTodos = useMemo(() => datedTodos.filter((m) => m.key.startsWith(month)), [datedTodos, month]);

  // 칸에 그릴 할 일 — 안 끝난 것만, 넣은 사람 색(12-31 LEAD «상대 일정도 보여야지» — 점만으로는 무엇인지 모른다)
  const openTodos = useMemo<GridTodo[]>(() => datedTodos.filter((m) => !m.td.isCompleted)
    .map(({ key, td }) => ({ id: td.id, key, title: td.title, tint: eventTint(null, td.userId === myId) })), [datedTodos, myId]);

  // 일정·할 일의 줄(주마다)
  const bars = useMemo(() => weeks.map((week) => weekBars(week, eventsByDate, openTodos)), [weeks, eventsByDate, openTodos]);

  // 칸의 점 — 줄로 못 그린 것만
  const dots = useMemo(() => {
    const out: Record<string, string[]> = {};
    weeks.forEach((week, i) => {
      for (const key of week) {
        out[key] = dayDots(eventsByDate[key] ?? [], bars[i] ?? [], openTodos.filter((td) => td.key === key));
      }
    });
    return out;
  }, [weeks, bars, eventsByDate, openTodos]);

  const timeFmt = useMemo(
    () => new Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit', hour12: false }),
    [i18n.language],
  );
  /** 일정 → 한 줄(when 은 이 달 목록에서만) */
  const eventRow = useCallback((e: EventSummary, when: string | null): CalendarItem => ({
    key: `e:${e.id}`, when, time: e.allDay ? null : timeFmt.format(e.startAt), title: e.title,
    mine: e.isOwn, color: e.color, eventId: e.id, todoId: null, done: false,
  }), [timeFmt]);
  /** 할 일 → 한 줄 */
  const todoRow = useCallback((td: Todo, when: string | null): CalendarItem => ({
    key: `t:${td.id}`, when, time: td.dueAt ? timeFmt.format(td.dueAt) : null, title: td.title,
    mine: td.userId === myId, color: null, eventId: null, todoId: td.id, done: td.isCompleted,
  }), [timeFmt, myId]);

  // 고른 날 카드 — 종일 일정 → 시간순 일정 → 할 일(완료 포함)
  const dayItems = useMemo<CalendarItem[]>(() => [
    ...[...(eventsByDate[selectedKey] ?? [])]
      .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.startAt.getTime() - b.startAt.getTime())
      .map((e) => eventRow(e, null)),
    ...todos.filter((td) => todoKey(td) === selectedKey).map((td) => todoRow(td, null)),
  ], [eventsByDate, todos, selectedKey, eventRow, todoRow]);

  // 이 달 일정 — 날짜 순(같은 날은 일정 → 할 일)
  const monthItems = useMemo<CalendarItem[]>(() => [
    ...monthEvents(monthWeeks(ym.year, ym.month0), eventsByDate)
      .map((m) => ({ day: m.first, item: { ...eventRow(m.event, m.when), past: m.last < todayKey } })),
    ...monthTodos
      .map((m) => ({ day: m.key, item: { ...todoRow(m.td, String(Number(m.key.slice(8)))), past: m.key < todayKey } })),
  ].sort((a, b) => a.day.localeCompare(b.day)).map((r) => r.item), [ym, eventsByDate, monthTodos, eventRow, todoRow, todayKey]);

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

  /** 날 고르기 — 흐린 앞뒤 달 칸이면 그 달로 넘어간다 */
  const pick = useCallback((key: string) => {
    if (!key.startsWith(month)) setYm({ year: Number(key.slice(0, 4)), month0: Number(key.slice(5, 7)) - 1 });
    setSelectedKey(key);
  }, [month]);

  // «+ 할 일» 시트
  const [todoSheet, setTodoSheet] = useState(false);
  const saveTodo = useCallback(async (title: string) => {
    // 커플 공간에 공유해야 상대 캘린더에도 보인다
    const created = await addTodo({
      title, contentType: 'todo', dueDate: parseLocalDate(selectedKey) ?? new Date(), spaceId: couple.spaceId,
    });
    return created != null;
  }, [addTodo, selectedKey, couple.spaceId]);

  // 할 일 고치기 시트 — 누른 할 일
  const [editing, setEditing] = useState<Todo | null>(null);
  /** 고친 제목·날짜 저장. 시각이 있던 할 일은 시각을 지킨 채 날짜만 옮긴다 */
  const saveEdit = async (todo: Todo, title: string, date: Date) => {
    const dueAt = todo.dueAt ? new Date(todo.dueAt) : null;
    dueAt?.setFullYear(date.getFullYear(), date.getMonth(), date.getDate());
    return editShared(todo.id, { title, dueDate: date, dueAt });
  };
  /** 일정 만들기 화면을 채워서 연다 — 저장하면 그 화면이 할 일을 지운다 */
  const makeEvent = (todo: Todo, title: string, date: Date) => {
    setEditing(null);
    const at = todo.dueAt ? new Date(todo.dueAt) : null;
    at?.setFullYear(date.getFullYear(), date.getMonth(), date.getDate());
    // 시트가 다 내려간 뒤에 연다 — iOS 는 닫히는 중에 다른 화면을 못 띄운다
    setTimeout(() => router.push({
      pathname: '/event/create',
      params: {
        todoId: todo.id,
        title,
        date: formatLocalDate(date),
        ...(at ? { startAt: at.toISOString() } : { allDay: 'true' }),
        ...(todo.content ? { memo: todo.content } : {}),
        // 나만 보던 할 일이 저절로 상대에게 보이지 않게
        ...(todo.spaceId ? {} : { onlyMe: 'true' }),
      },
    }), SHEET_CLOSE_MS);
  };

  return (
    <>
      <CoupleCalendarView
        monthTitle={monthTitle}
        monthItems={monthItems}
        loading={loading}
        who={<PartnerTag />}
        plans={partnerName && (
          <>
            <ChangeCards spaceId={couple.spaceId} partnerName={partnerName} onEventsChanged={reload} />
            <PlanCards spaceId={couple.spaceId} partnerName={partnerName} plans={plans} reload={reloadPlans} onBooked={reload} />
          </>
        )}
        onPrev={() => move(-1)}
        onNext={() => move(1)}
        onToday={month === todayKey.slice(0, 7) ? undefined : () => pick(todayKey)}
        grid={{ weeks, month, todayKey, selectedKey, dots, bars, covers, marks, onSelect: pick }}
        day={{
          title: dayTitle,
          mark: marks[selectedKey] ?? null,
          items: dayItems,
          onAddEvent: () => router.push({ pathname: '/event/create', params: { date: selectedKey } }),
          onAddTodo: () => setTodoSheet(true),
          onAskPlan: partnerName && selectedKey >= todayKey ? () => setAsking(true) : undefined,
          onOpenEvent: (id) => router.push(`/event/${id}`),
          onToggleTodo: (id) => { void toggleTodo(id); },
          onEditTodo: (id) => setEditing(todos.find((td) => td.id === id) ?? null),
        }}
        bottom={<NLInputBar palette={CRAYON_PALETTE} onEventCreated={reload} />}
      />
      <QuickTodoSheet
        visible={todoSheet}
        dateLabel={dayTitle}
        onClose={() => setTodoSheet(false)}
        onSave={saveTodo}
      />
      {asking && partnerName && (
        <PlanAskSheet
          spaceId={couple.spaceId}
          partnerName={partnerName}
          dayKey={selectedKey}
          onClose={() => setAsking(false)}
          onSent={() => { void reloadPlans(); }}
        />
      )}
      {editing && (
        <TodoEditSheet
          key={editing.id}
          todo={editing}
          onClose={() => setEditing(null)}
          onSave={(title, date) => saveEdit(editing, title, date)}
          onDelete={() => removeShared(editing.id)}
          onMakeEvent={(title, date) => makeEvent(editing, title, date)}
        />
      )}
    </>
  );
}
