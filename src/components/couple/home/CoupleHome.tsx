/**
 * CoupleHome — 둘의 홈(2.0 단계 D · 시안 mock-crayon «둘의 홈»).
 *
 *  ┌ HomeHero      이름 ♥ 이름 · 큰 «312일째» · «2026. 2. 11.부터»(혼자면 «부르기», 날짜 없으면 «사귄 날 정하기»)
 *  ├ MilestoneCard 다음 기념일 D-N + 막대(100일 단위·주년·직접 넣은 것 중 가장 가까운 것 — LEAD 12-21)
 *  ├ QuestionCard  오늘의 질문 상태 + 콕 찌르기
 *  ├ TodayCard     오늘 일정·할 일(누가)
 *  └ PhotoPair     최근 사진 두 장
 * 옛 홈의 제안·날씨·AI 카드·자연어 입력창은 여기 없다(입력창은 캘린더에 그대로 있다 — 계획서 단계 D).
 * 폭 480 기둥(다른 커플 화면과 같다) · 종이 바탕 고정(다크 모드는 아직 정하지 않음).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CRAYON } from '@/constants/coupleTheme';
import { useCoupleCall } from '@/hooks/useCoupleCall';
import { useCoupleHome } from '@/hooks/useCoupleHome';
import { getViewRange } from '@/lib/calendarRange';
import { formatLocalDate } from '@/lib/coupleDays';
import * as coupleService from '@/services/coupleService';
import type { CoupleSummary } from '@/services/coupleService';
import { trackFunnel } from '@/services/funnelService';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';
import { useEventStore } from '@/stores/eventStore';
import { useTodoStore } from '@/stores/todoStore';
import { HomeHero } from './HomeHero';
import { MilestoneCard } from './MilestoneCard';
import { PhotoPair } from './PhotoPair';
import { QuestionCard } from './QuestionCard';
import { TodayCard, type TodayItem } from './TodayCard';

/** 기둥 폭·좌우 여백 */
const COLUMN_MAX = 480;
const SIDE = 20;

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
  const call = useCoupleCall();
  const myName = me?.nickname || t('couple.me');
  const partnerName = couple.partner ? (couple.partner.nickname || t('couple.q_partner_default')) : null;

  const home = useCoupleHome(couple.spaceId, couple.startedOn);

  // ── 오늘 일정·할 일(기존 store — 캘린더와 같은 값) ─────────────────────────
  const fetchEvents = useEventStore((s) => s.fetchEvents);
  const eventsByDate = useEventStore((s) => s.eventsByDate);
  const todos = useTodoStore((s) => s.todos);
  const fetchTodos = useTodoStore((s) => s.fetchTodos);
  const toggleTodo = useTodoStore((s) => s.toggleTodo);

  /** 오늘 + 캘린더 첫 화면(주·월) 범위를 미리 읽는다 — 옛 홈과 같은 이유(캘린더 첫 진입이 늦던 문제) */
  const loadToday = useCallback(() => {
    const now = new Date();
    void fetchEvents(getViewRange(now, 'week'));
    void fetchEvents(getViewRange(now, 'month'));
    const { start, end } = todayRange();
    void fetchTodos({ contentType: 'todo', dueAfter: start, dueBefore: end });
  }, [fetchEvents, fetchTodos]);

  useEffect(() => {
    loadToday();
    // 퍼널: 홈까지 와야 앱을 «써 본» 것(세션당 1회는 서비스가 막는다)
    void trackFunnel('home_view');
  }, [loadToday]);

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
  const handlePickDate = useCallback(async (value: string) => {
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
  }, [couple.spaceId, refreshCouple, t]);

  // ── 당겨서 새로 고침(앱만 — 웹은 탭을 다시 열면 읽는다) ─────────────────────
  const [refreshing, setRefreshing] = useState(false);
  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    loadToday();
    await Promise.all([home.reload(), refreshCouple()]);
    setRefreshing(false);
  }, [loadToday, home, refreshCouple]);

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={styles.column}
        showsVerticalScrollIndicator={false}
        refreshControl={Platform.OS !== 'web'
          ? <RefreshControl refreshing={refreshing} onRefresh={() => { void handleRefresh(); }} tintColor={CRAYON.coral} />
          : undefined}
        testID="couple-home"
      >
        <HomeHero
          myName={myName}
          partnerName={partnerName}
          startedOn={couple.startedOn}
          savingDate={savingDate}
          onPickDate={(v) => { void handlePickDate(v); }}
          onCall={() => { void call(); }}
        />
        {notice && <Text style={styles.notice}>{notice}</Text>}
        {home.milestone && <MilestoneCard milestone={home.milestone} />}
        <QuestionCard
          view={home.questionView}
          state={home.questionState}
          partnerName={partnerName ?? t('couple.q_partner_default')}
          hasPartner={partnerName != null}
          nudging={home.nudging}
          nudgeNotice={home.nudgeNotice}
          onNudge={() => { void home.nudge(); }}
        />
        <TodayCard items={todayItems} onCompleteTodo={(id) => { void toggleTodo(id); }} />
        <PhotoPair photos={home.photos} />
        <View style={styles.bottom} />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CRAYON.paper },
  column: { width: '100%', maxWidth: COLUMN_MAX, alignSelf: 'center', paddingHorizontal: SIDE, gap: 16 },
  notice: { fontSize: 13, color: CRAYON.danger, textAlign: 'center' },
  bottom: { height: 24 },
});
