/**
 * DayCard — 둘의 캘린더 아래 «고른 날» 카드(2.0 · 시안 «12월 20일 (일) + 추가»).
 *
 * 머리: 날짜 · 기념일 이름 · «+ 일정»«+ 할 일»(한 번 누름으로 바로 — LEAD 12-20 «핵심 행동 한 번 누름»).
 * 줄: 누가 넣었는지 색 점 + (할 일이면 네모) + 시간 + 제목. 일정 줄은 누르면 상세, 할 일 줄은 누르면 완료/되돌리기.
 * 버튼끼리 겹치지 않게 줄마다 Pressable 하나만 둔다(웹에서 <button> 안 <button> 이 되지 않게).
 */
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';

/** 날짜 카드 한 줄 */
export interface DayItem {
  key: string;
  /** 'HH:mm'. 종일·할 일 = null */
  time: string | null;
  title: string;
  /** 내가 넣었나(점 색) */
  mine: boolean;
  /** 일정이면 일정 id, 할 일이면 null */
  eventId: string | null;
  /** 할 일이면 할 일 id, 일정이면 null */
  todoId: string | null;
  /** 할 일 완료 여부(일정은 false) */
  done: boolean;
}

export interface DayCardProps {
  /** 머리 날짜(«12월 20일 (일)») */
  title: string;
  /** 그날 기념일 이름(없으면 null) */
  mark: string | null;
  items: DayItem[];
  onAddEvent: () => void;
  onAddTodo: () => void;
  onOpenEvent: (eventId: string) => void;
  onToggleTodo: (todoId: string) => void;
}

export function DayCard({ title, mark, items, onAddEvent, onAddTodo, onOpenEvent, onToggleTodo }: DayCardProps) {
  const { t } = useTranslation();
  return (
    <CrayonBox seed={31} style={styles.card} testID="couple-cal-day-card">
      <View style={styles.head}>
        <Text style={styles.title} numberOfLines={1}>{title}</Text>
        {mark != null && <Text style={styles.mark} numberOfLines={1}>{mark}</Text>}
        <View style={styles.spacer} />
        <Pressable onPress={onAddEvent} hitSlop={8} accessibilityRole="button" testID="couple-cal-add-event">
          <Text style={styles.add}>{t('couple.c_add_event')}</Text>
        </Pressable>
        <Pressable onPress={onAddTodo} hitSlop={8} accessibilityRole="button" testID="couple-cal-add-todo">
          <Text style={styles.add}>{t('couple.c_add_todo')}</Text>
        </Pressable>
      </View>

      {items.length === 0 && <Text style={styles.empty}>{t('couple.c_empty')}</Text>}

      {items.map((item) => (
        <Pressable
          key={item.key}
          style={styles.row}
          onPress={() => {
            if (item.todoId != null) onToggleTodo(item.todoId);
            else if (item.eventId != null) onOpenEvent(item.eventId);
          }}
          accessibilityRole={item.todoId != null ? 'checkbox' : 'button'}
          accessibilityState={item.todoId != null ? { checked: item.done } : undefined}
          accessibilityLabel={item.title}
          testID={item.todoId != null ? 'couple-cal-todo' : 'couple-cal-event'}
        >
          <View style={[styles.dot, { backgroundColor: item.mine ? CRAYON.coral : CRAYON.sky }]} />
          {item.todoId != null && (
            <Ionicons name={item.done ? 'checkbox' : 'square-outline'} size={18} color={item.done ? CRAYON.inkSub : CRAYON.ink} />
          )}
          {item.time != null && <Text style={styles.time}>{item.time}</Text>}
          <Text style={[styles.itemTitle, item.done && styles.itemDone]} numberOfLines={1}>{item.title}</Text>
        </Pressable>
      ))}
    </CrayonBox>
  );
}

const styles = StyleSheet.create({
  card: { paddingHorizontal: 18, paddingVertical: 16, gap: 10 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { fontSize: 15, fontWeight: '700', color: CRAYON.ink, flexShrink: 1 },
  mark: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 15, color: CRAYON.coral, flexShrink: 1 },
  spacer: { flex: 1 },
  add: { fontSize: 14, fontWeight: '700', color: CRAYON.coral },
  empty: { fontSize: 14, color: CRAYON.inkSub },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 28 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  time: { fontSize: 14, color: CRAYON.ink, fontVariant: ['tabular-nums'] },
  itemTitle: { flex: 1, fontSize: 15, color: CRAYON.ink },
  itemDone: { color: CRAYON.inkSub, textDecorationLine: 'line-through' },
});
