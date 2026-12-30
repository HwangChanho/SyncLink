/**
 * DayCard — 둘의 캘린더 아래 «고른 날» 카드(2.0 · 시안 «12월 20일 (일) + 추가»).
 *
 * 머리: 날짜 · 기념일 이름 · «+ 일정»«+ 할 일»«+ 약속»(좁으면 단추들이 아랫줄로 · 한 번 누름으로 바로 — LEAD 12-20 «핵심 행동 한 번 누름»).
 * 줄: CalendarRow(일정 = 상세 · 할 일 네모 = 완료/되돌리기 · 할 일 글 = 고치기).
 */
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { CalendarRow, type CalendarItem, type CalendarRowActions } from './CalendarRow';

export interface DayCardProps extends CalendarRowActions {
  /** 머리 날짜(«12월 20일 (일)») */
  title: string;
  /** 그날 기념일 이름(없으면 null) */
  mark: string | null;
  items: CalendarItem[];
  onAddEvent: () => void;
  onAddTodo: () => void;
  /** 상대에게 약속 청하기 — 상대가 없거나 지난 날이면 숨긴다 */
  onAskPlan?: (() => void) | undefined;
}

export function DayCard({ title, mark, items, onAddEvent, onAddTodo, onAskPlan, ...actions }: DayCardProps) {
  const { t } = useTranslation();
  return (
    <CrayonBox seed={31} style={styles.card} testID="couple-cal-day-card">
      <View style={styles.head}>
        <Text style={styles.title} numberOfLines={1}>{title}</Text>
        {mark != null && <Text style={styles.mark} numberOfLines={1}>{mark}</Text>}
        <View style={styles.adds}>
        <Pressable onPress={onAddEvent} hitSlop={8} accessibilityRole="button" testID="couple-cal-add-event">
          <Text style={styles.add}>{t('couple.c_add_event')}</Text>
        </Pressable>
        <Pressable onPress={onAddTodo} hitSlop={8} accessibilityRole="button" testID="couple-cal-add-todo">
          <Text style={styles.add}>{t('couple.c_add_todo')}</Text>
        </Pressable>
        {onAskPlan && (
          <Pressable onPress={onAskPlan} hitSlop={8} accessibilityRole="button" testID="couple-cal-ask-plan">
            <Text style={styles.add}>{t('couple.c_ask_plan')}</Text>
          </Pressable>
        )}
        </View>
      </View>

      {items.length === 0 && <Text style={styles.empty}>{t('couple.c_empty')}</Text>}

      {items.length > 0 && (
        <View>{items.map((item) => <CalendarRow key={item.key} item={item} {...actions} />)}</View>
      )}
    </CrayonBox>
  );
}

const styles = StyleSheet.create({
  card: { paddingHorizontal: 18, paddingVertical: 16, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  title: { fontSize: 15, fontWeight: '700', color: CRAYON.ink, flexShrink: 1 },
  mark: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 15, color: CRAYON.coral, flexShrink: 1 },
  adds: { flexDirection: 'row', gap: 12, marginLeft: 'auto' },
  add: { fontSize: 14, fontWeight: '700', color: CRAYON.coral },
  empty: { fontSize: 14, color: CRAYON.inkSub },
});
