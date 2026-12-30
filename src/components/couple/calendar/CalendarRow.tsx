/**
 * CalendarRow — 일정·할 일 한 줄. «고른 날» 카드와 «이 달 일정» 카드가 같이 쓴다.
 *   [날짜] 색 막대 [시간] 제목 [넣은 사람 점]
 * 할 일은 앞에 네모가 있다: 네모 = 완료/되돌리기 · 글 = 고치기. 일정은 글 = 일정 화면.
 * 네모와 글은 나란히 둔 두 버튼이다(웹에서 버튼 안에 버튼이 들어가지 않게).
 */
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '@/components/common/AppText';
import { CRAYON } from '@/constants/coupleTheme';
import { eventTint, pickedColor } from '@/lib/eventColor';

export interface CalendarItem {
  key: string;
  /** 날짜(«5»·«5–8») — 이 달 목록에서만. 날짜 카드에서는 null */
  when: string | null;
  /** 'HH:mm'. 종일·시각 없는 할 일 = null */
  time: string | null;
  title: string;
  /** 내가 넣었나 */
  mine: boolean;
  /** 일정에 저장된 색(고른 색이 아니면 넣은 사람 색으로 보인다). 할 일은 null */
  color: string | null;
  /** 일정이면 일정 id, 할 일이면 null */
  eventId: string | null;
  /** 할 일이면 할 일 id, 일정이면 null */
  todoId: string | null;
  /** 할 일 완료 여부(일정은 false) */
  done: boolean;
  /** 지난 날의 것 — 흐리게 */
  past?: boolean | undefined;
}

export interface CalendarRowActions {
  onOpenEvent: (eventId: string) => void;
  onToggleTodo: (todoId: string) => void;
  onEditTodo: (todoId: string) => void;
}

export function CalendarRow({ item, onOpenEvent, onToggleTodo, onEditTodo }: { item: CalendarItem } & CalendarRowActions) {
  const { todoId, eventId } = item;
  return (
    <View style={[styles.row, item.past && styles.past]}>
      {item.when != null && <Text style={styles.when} numberOfLines={1}>{item.when}</Text>}
      {todoId != null && (
        <Pressable
          onPress={() => onToggleTodo(todoId)}
          hitSlop={{ left: 10, right: 4 }}
          style={styles.check}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: item.done }}
          accessibilityLabel={item.title}
          testID="couple-cal-todo-check"
        >
          <Ionicons name={item.done ? 'checkbox' : 'square-outline'} size={20} color={item.done ? CRAYON.inkSub : CRAYON.ink} />
        </Pressable>
      )}
      <Pressable
        onPress={() => { if (todoId != null) onEditTodo(todoId); else if (eventId != null) onOpenEvent(eventId); }}
        style={({ pressed }) => [styles.open, pressed && styles.pressed]}
        accessibilityRole="button"
        testID={todoId != null ? 'couple-cal-todo' : 'couple-cal-event'}
      >
        <View style={[styles.bar, { backgroundColor: eventTint(item.color, item.mine) }]} />
        {item.time != null && <Text style={styles.time}>{item.time}</Text>}
        <Text style={[styles.title, item.done && styles.done]} numberOfLines={1}>{item.title}</Text>
        {/* 색을 따로 고른 일정은 막대만으로 누가 넣었는지 알 수 없다 */}
        {pickedColor(item.color) && <View style={[styles.who, { backgroundColor: eventTint(null, item.mine) }]} />}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  past: { opacity: 0.5 },
  when: { width: 44, fontSize: 14, fontWeight: '700', color: CRAYON.inkSub, fontVariant: ['tabular-nums'] },
  check: { minHeight: 44, justifyContent: 'center' },
  open: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  pressed: { opacity: 0.6 },
  bar: { width: 6, height: 18, borderRadius: 3 },
  time: { fontSize: 14, color: CRAYON.ink, fontVariant: ['tabular-nums'] },
  title: { flex: 1, fontSize: 15, color: CRAYON.ink },
  done: { color: CRAYON.inkSub, textDecorationLine: 'line-through' },
  who: { width: 7, height: 7, borderRadius: 4 },
});
