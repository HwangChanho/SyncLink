/**
 * CoupleCalendarView — 둘의 캘린더 «그리기»(2.0 · LEAD 12-21 «달 한 장 + 자연어 입력»).
 *
 * 머리(«2026년 12월» 손글씨 + ‹ ›) → 달력 한 장(MonthGrid · 옆으로 밀어 달 넘기기) → 고른 날 카드(DayCard) → 이 달 일정(MonthList).
 * 데이터·이동은 받는다 — 실제 화면(CoupleCalendar)과 둘러보기 예시(CalendarDemo)가 같이 쓴다.
 * 자연어 입력창 같은 «화면 아래 고정» 부분은 bottom 으로 받아 스크롤 밖에 둔다.
 */
import { useCallback, useRef, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { DayCard, type DayCardProps } from './DayCard';
import type { CalendarItem } from './CalendarRow';
import { MonthGrid, type MonthGridProps } from './MonthGrid';
import { MonthList } from './MonthList';
import { SwipeMonth } from './SwipeMonth';

/** 끌기를 마친 뒤 이만큼은 칸 누름을 버린다(웹은 손을 떼면 누름도 같이 온다) */
const AFTER_DRAG_MS = 300;

export interface CoupleCalendarViewProps {
  /** 머리 제목(«2026년 12월») */
  monthTitle: string;
  grid: MonthGridProps;
  day: DayCardProps;
  /** 이 달 일정·할 일 모두(날짜 순) */
  monthItems: CalendarItem[];
  /** 서버에서 읽는 중 — 머리에 작은 도는 표시 */
  loading?: boolean | undefined;
  onPrev: () => void;
  onNext: () => void;
  /** 오늘로 돌아가기 — 다른 달을 볼 때만 준다 */
  onToday?: (() => void) | undefined;
  /** 머리 위에 붙일 것(예시 표) */
  badge?: ReactNode | undefined;
  /** 머리 바로 아래에 붙일 것(누구와의 캘린더인지) */
  who?: ReactNode | undefined;
  /** 달력 위에 붙일 것(볼 것이 남은 약속) */
  plans?: ReactNode | undefined;
  /** 날짜 카드 아래(스크롤 안)에 붙일 것(예시의 «로그인하고…» 버튼) */
  afterDay?: ReactNode | undefined;
  /** 화면 아래 고정(스크롤 밖) — 자연어 입력창 */
  bottom?: ReactNode | undefined;
}

export function CoupleCalendarView({ monthTitle, grid, day, monthItems, loading, onPrev, onNext, onToday, badge, who, plans, afterDay, bottom }: CoupleCalendarViewProps) {
  const { t } = useTranslation();
  const draggedAt = useRef(0);
  const markDrag = useCallback(() => { draggedAt.current = Date.now(); }, []);
  const select = (key: string) => { if (Date.now() - draggedAt.current > AFTER_DRAG_MS) grid.onSelect(key); };
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <ScrollView
        contentContainerStyle={styles.column}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        testID="couple-calendar"
      >
        {badge}
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header" testID="couple-cal-title">{monthTitle}</Text>
          {loading && <ActivityIndicator color={CRAYON.coral} size="small" />}
          {onToday && (
            <Pressable onPress={onToday} hitSlop={8} style={({ pressed }) => [styles.today, pressed && styles.todayPressed]} accessibilityRole="button" testID="couple-cal-today">
              <Text style={styles.todayText}>{t('couple.h_today')}</Text>
            </Pressable>
          )}
          <Pressable onPress={onPrev} hitSlop={10} style={styles.arrow} accessibilityRole="button" accessibilityLabel={t('couple.c_prev')} testID="couple-cal-prev">
            <Ionicons name="chevron-back" size={22} color={CRAYON.ink} />
          </Pressable>
          <Pressable onPress={onNext} hitSlop={10} style={styles.arrow} accessibilityRole="button" accessibilityLabel={t('couple.c_next')} testID="couple-cal-next">
            <Ionicons name="chevron-forward" size={22} color={CRAYON.ink} />
          </Pressable>
        </View>
        {who}
        {plans}
        <SwipeMonth onMove={(delta) => (delta < 0 ? onPrev() : onNext())} onDragEnd={markDrag}>
          <MonthGrid {...grid} onSelect={select} />
        </SwipeMonth>
        <DayCard {...day} />
        <MonthList items={monthItems} onOpenEvent={day.onOpenEvent} onToggleTodo={day.onToggleTodo} onEditTodo={day.onEditTodo} />
        {afterDay}
      </ScrollView>
      {bottom}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CRAYON.paper },
  column: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 20, paddingBottom: 24, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingTop: 12 },
  title: { flex: 1, fontFamily: CRAYON_DISPLAY_FONT, fontSize: 28, color: CRAYON.ink },
  arrow: { padding: 4 },
  today: { minHeight: 32, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 16, backgroundColor: CRAYON.highlight },
  todayPressed: { opacity: 0.6 },
  todayText: { fontSize: 13, fontWeight: '700', color: CRAYON.ink },
});
