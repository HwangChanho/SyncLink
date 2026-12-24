/**
 * CoupleCalendarView — 둘의 캘린더 «그리기»(2.0 · LEAD 12-21 «달 한 장 + 자연어 입력»).
 *
 * 머리(«2026년 12월» 손글씨 + ‹ ›) → 달력 한 장(MonthGrid) → 고른 날 카드(DayCard).
 * 데이터·이동은 받는다 — 실제 화면(CoupleCalendar)과 둘러보기 예시(CalendarDemo)가 같이 쓴다.
 * 자연어 입력창 같은 «화면 아래 고정» 부분은 bottom 으로 받아 스크롤 밖에 둔다.
 */
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { DayCard, type DayCardProps } from './DayCard';
import { MonthGrid, type MonthGridProps } from './MonthGrid';

export interface CoupleCalendarViewProps {
  /** 머리 제목(«2026년 12월») */
  monthTitle: string;
  grid: MonthGridProps;
  day: DayCardProps;
  onPrev: () => void;
  onNext: () => void;
  /** 머리 위에 붙일 것(예시 표) */
  badge?: ReactNode | undefined;
  /** 머리 바로 아래에 붙일 것(누구와의 캘린더인지) */
  who?: ReactNode | undefined;
  /** 날짜 카드 아래(스크롤 안)에 붙일 것(예시의 «로그인하고…» 버튼) */
  afterDay?: ReactNode | undefined;
  /** 화면 아래 고정(스크롤 밖) — 자연어 입력창 */
  bottom?: ReactNode | undefined;
}

export function CoupleCalendarView({ monthTitle, grid, day, onPrev, onNext, badge, who, afterDay, bottom }: CoupleCalendarViewProps) {
  const { t } = useTranslation();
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
          <Pressable onPress={onPrev} hitSlop={10} style={styles.arrow} accessibilityRole="button" accessibilityLabel={t('couple.c_prev')} testID="couple-cal-prev">
            <Ionicons name="chevron-back" size={22} color={CRAYON.ink} />
          </Pressable>
          <Pressable onPress={onNext} hitSlop={10} style={styles.arrow} accessibilityRole="button" accessibilityLabel={t('couple.c_next')} testID="couple-cal-next">
            <Ionicons name="chevron-forward" size={22} color={CRAYON.ink} />
          </Pressable>
        </View>
        {who}
        <MonthGrid {...grid} />
        <DayCard {...day} />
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
});
