/**
 * CoupleHome — 둘의 홈 «데이터 연결»(2.0 단계 D). 그리기는 CoupleHomeView 가 한다.
 *
 * 서버 카드 데이터(다음 기념일·질문·사진)는 useCoupleHome, 오늘 일정·할 일은 기존 eventStore·todoStore(캘린더와 같은 값).
 * 카드를 누르면 각 탭(질문·캘린더·사진)으로 간다. 옛 홈의 제안·날씨·AI 카드·자연어 입력창은 없다
 * (입력창은 캘린더에 그대로 있다 — 계획서 단계 D).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { useCoupleCall } from '@/hooks/useCoupleCall';
import { useCoupleHome } from '@/hooks/useCoupleHome';
import { useDatePlans } from '@/hooks/useDatePlans';
import { useCoupleLocation } from '@/hooks/useCoupleLocation';
import { usePartnerCall } from '@/hooks/usePartnerCall';
import { calendarWindow } from '@/lib/calendarRange';
import { formatLocalDate } from '@/lib/coupleDays';
import { logError } from '@/lib/errorLogger';
import { currentMoods, type Mood } from '@/lib/coupleMood';
import * as coupleService from '@/services/coupleService';
import type { CoupleSummary } from '@/services/coupleService';
import { trackFunnel } from '@/services/funnelService';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';
import { useEventStore } from '@/stores/eventStore';
import { usePlanSignalStore } from '@/stores/planSignalStore';
import { useTodoStore } from '@/stores/todoStore';
import { withWait } from '@/stores/waitStore';
import { FreeBannerAd } from '@/components/ads/FreeBannerAd';
import { LocationCard } from '@/components/couple/location/LocationCard';
import { TermsNotice } from '@/components/couple/location/TermsNotice';
import { ChangeCards } from '@/components/couple/plan/ChangeCards';
import { PlanCards } from '@/components/couple/plan/PlanCards';
import { SwitchPartnerSheet } from '@/components/couple/SwitchPartnerSheet';
import { CardHold } from './CardHold';
import { CoupleHomeView } from './CoupleHomeView';
import { LetterCard } from './LetterCard';
import { MoodRow } from './MoodRow';
import { MilestoneParty } from './MilestoneParty';
import type { TodayItem } from './TodayCard';

/** 배너 자리 — 가운데 */
const AD_STYLE = { alignItems: 'center' } as const;

/** 오늘 0시 ~ 23:59:59 */
function todayRange(): { start: Date; end: Date } {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setHours(23, 59, 59, 999);
  return { start, end };
}

export function CoupleHome({ couple }: { couple: CoupleSummary }) {
  const { t, i18n } = useTranslation();
  const me = useAuthStore((s) => s.user);
  const refreshCouple = useCoupleStore((s) => s.refresh);
  const many = useCoupleStore((s) => s.couples.length > 1);
  const [switching, setSwitching] = useState(false);
  const call = useCoupleCall();
  const myName = me?.nickname || t('couple.me');
  const partnerName = couple.partner ? (couple.partner.nickname || t('couple.q_partner_default')) : null;

  const home = useCoupleHome(couple.spaceId, couple.startedOn);
  const { plans, reload: reloadPlans } = useDatePlans(partnerName ? couple.spaceId : null);
  const { value: where, wasOn } = useCoupleLocation(couple.spaceId);

  // ── 오늘 일정·할 일(기존 store — 캘린더와 같은 값) ─────────────────────────
  const fetchEvents = useEventStore((s) => s.fetchEvents);
  const eventsByDate = useEventStore((s) => s.eventsByDate);
  /** 오늘 일정을 한 번은 읽었거나 읽기에 실패했나(실패해도 일정은 넣을 수 있어야 한다) */
  const todayRead = useEventStore((s) => s.fetchedDateKeys.has(formatLocalDate(new Date())) || s.error !== null);
  const todos = useTodoStore((s) => s.todos);
  const fetchTodos = useTodoStore((s) => s.fetchTodos);
  const toggleTodo = useTodoStore((s) => s.toggleTodo);

  /** 오늘 + 캘린더 첫 화면 범위를 미리 읽는다 — 옛 홈과 같은 이유(캘린더 첫 진입이 늦던 문제) */
  const loadToday = useCallback(() => {
    // 할 일은 내 것 + 커플 공간에 공유된 상대 것(둘의 할 일 — LEAD 12-21)
    const now = new Date();
    // 늘 다시 읽는다 — 상대가 바꾼 오늘 일정이 보이게(store 는 읽은 날을 건너뛴다)
    void fetchEvents(calendarWindow(now.getFullYear(), now.getMonth()), { force: true });
    const { start, end } = todayRange();
    void fetchTodos({ contentType: 'todo', dueAfter: start, dueBefore: end, withSpaceId: couple.spaceId });
  }, [fetchEvents, fetchTodos, couple.spaceId]);

  // 들어올 때 · 이 탭을 보다가 앱이 앞으로 올 때(카드 데이터는 useCoupleHome 이 들어올 때 읽는다)
  const { reload: reloadCards } = home;
  useFocusEffect(useCallback(() => {
    loadToday();
    const sub = AppState.addEventListener('change', (s) => {
      if (s !== 'active') return;
      loadToday();
      void reloadCards();
    });
    return () => sub.remove();
  }, [loadToday, reloadCards]));

  useEffect(() => {
    // 퍼널: 홈까지 와야 앱을 «써 본» 것(세션당 1회는 서비스가 막는다)
    void trackFunnel('home_view');
  }, []);

  const todayItems = useMemo<TodayItem[]>(() => {
    const key = formatLocalDate(new Date());
    const timeFmt = new Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit', hour12: false });
    const events = [...(eventsByDate[key] ?? [])]
      .sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.startAt.getTime() - b.startAt.getTime())
      .map((e): TodayItem => ({
        key: `e:${e.id}`,
        time: e.allDay ? null : timeFmt.format(e.startAt),
        title: e.title,
        who: e.isOwn ? myName : (e.ownerNickname || partnerName || t('couple.q_partner_default')),
        mine: e.isOwn,
        color: e.color,
        todoId: null,
      }));
    const dueToday = todos
      .filter((td) => !td.isCompleted && td.dueDate != null && formatLocalDate(td.dueDate) === key)
      .map((td): TodayItem => ({
        key: `t:${td.id}`,
        time: null,
        title: td.title,
        who: td.userId === me?.id ? myName : (partnerName ?? t('couple.q_partner_default')),
        mine: td.userId === me?.id,
        todoId: td.id,
      }));
    return [...events, ...dueToday];
  }, [eventsByDate, todos, me?.id, myName, partnerName, i18n.language, t]);

  // ── 사귄 날 정하기 ────────────────────────────────────────────────────────
  const [savingDate, setSavingDate] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const handlePickDate = useCallback((value: string) => withWait(async () => {
    setSavingDate(true);
    setNotice(null);
    try {
      await coupleService.setStartedOn(couple.spaceId, value);
      await refreshCouple();
    } catch {
      setNotice(t('couple.err_unknown'));
    } finally {
      setSavingDate(false);
    }
  }), [couple.spaceId, refreshCouple, t]);

  // ── 마음 날씨 ─────────────────────────────────────────────────────────────
  const { pickMood } = home;
  const handlePickMood = useCallback((mood: Mood | null) => withWait(async () => {
    setNotice(null);
    try {
      await pickMood(mood);
    } catch {
      setNotice(t('couple.err_unknown'));
    }
  }), [pickMood, t]);

  // ── 상대 부르기(112) ───────────────────────────────────────────────────────
  const { left: callLeft, call: callPartner } = usePartnerCall(couple.spaceId);
  const handleCallPartner = useCallback(() => withWait(async () => {
    setNotice(null);
    try {
      await callPartner();
    } catch (error) {
      logError({ context: 'couple.call_partner', error });
      setNotice(t('couple.err_unknown'));
    }
  }), [callPartner, t]);

  // ── 당겨서 새로 고침(앱만 — 웹은 탭을 다시 열면 읽는다) ─────────────────────
  const [refreshing, setRefreshing] = useState(false);
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    loadToday();
    usePlanSignalStore.getState().ring(); // 약속·일정 바꾸기 카드도 다시 읽는다
    await Promise.all([home.reload(), refreshCouple()]);
    setRefreshing(false);
  }, [loadToday, home, refreshCouple]);

  return (
    <>
    <CoupleHomeView
      myName={myName}
      partnerName={partnerName}
      startedOn={couple.startedOn}
      milestone={home.milestone}
      milestoneHold={home.milestoneHold}
      questionView={home.questionView}
      questionState={home.questionState}
      nudging={home.nudging}
      nudgeNotice={home.nudgeNotice}
      todayItems={todayItems}
      todayLoading={!todayRead}
      photos={home.photos}
      savingDate={savingDate}
      plans={partnerName && (
        <>
          <ChangeCards spaceId={couple.spaceId} partnerName={partnerName} onEventsChanged={loadToday} />
          <PlanCards spaceId={couple.spaceId} partnerName={partnerName} plans={plans} reload={reloadPlans} onBooked={loadToday} />
        </>
      )}
      mood={partnerName && home.moods ? (
        <MoodRow
          {...currentMoods(home.moods, me?.id, new Date())}
          myName={myName}
          partnerName={partnerName}
          onPick={(m) => { void handlePickMood(m); }}
          onCall={() => { void handleCallPartner(); }}
          callLeft={callLeft}
        />
      ) : partnerName && !home.settled ? (
        <CardHold><MoodRow mine={null} partner={null} myName={myName} partnerName={partnerName} onPick={() => undefined} onCall={() => undefined} callLeft={0} /></CardHold>
      ) : undefined}
      letter={home.letters ? <LetterCard letters={home.letters} partnerName={partnerName} onOpen={() => router.push('/couple/letters')} />
        : !home.settled ? <CardHold><LetterCard letters={[]} partnerName={partnerName} onOpen={() => undefined} /></CardHold> : undefined}
      location={!partnerName ? (
        // 혼자일 때도 이런 기능이 있다는 것은 보인다 — 누르면 소개와 «부르기»
        <LocationCard mine={null} partner={null} now={0} myName={myName} partnerName="" onOpen={() => router.push('/couple/location')} />
      ) : where || wasOn !== null ? (
        <>
          <LocationCard {...(where ?? { mine: null, partner: null, now: 0, waiting: wasOn === true })} myName={myName} partnerName={partnerName} onOpen={() => router.push('/couple/location')} />
          {(where?.mine || where?.partner) && <TermsNotice />}
        </>
      ) : undefined}
      notice={notice}
      refreshing={refreshing}
      onRefresh={() => { void handleRefresh(); }}
      onPickDate={(v) => { void handlePickDate(v); }}
      onCall={(otherApp) => { void call(otherApp); }}
      onSwitch={many ? () => setSwitching(true) : undefined}
      onOpenMilestone={() => router.push('/couple/anniversaries')}
      onNudge={() => { void home.nudge(); }}
      onOpenQuestion={() => router.push('/(tabs)/question')}
      onOpenPlay={() => router.push('/couple/play')}
      onOpenToday={() => router.push('/(tabs)/calendar')}
      onCompleteTodo={(id) => { void toggleTodo(id); }}
      onOpenPhotos={() => router.push('/(tabs)/photos')}
      onDraw={couple.partner ? () => router.push('/couple/draw') : undefined}
      footer={<FreeBannerAd style={AD_STYLE} />}
    />
    <MilestoneParty spaceId={couple.spaceId} milestone={home.milestone} myName={myName} partnerName={partnerName} />
    <SwitchPartnerSheet visible={switching} onClose={() => setSwitching(false)} />
    </>
  );
}
