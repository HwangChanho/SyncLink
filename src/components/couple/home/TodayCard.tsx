/**
 * TodayCard — 둘의 홈 «오늘» 카드(시안 mock-crayon «오늘 둘의 일정»: 시간·제목 · 오른쪽에 누가).
 *
 * 일정과 할 일을 한 목록에(일정 먼저, 시간순). 할 일은 네모를 눌러 바로 끝낼 수 있다(핵심 행동 한 번 누름).
 * 누가 = 이름 + 색 점(나 = 코랄 · 상대 = 하늘 — 캘린더 시안의 점과 같은 색).
 * 제목·각 줄의 글 자리를 누르면 캘린더(네모는 그 옆에 따로 — 버튼 안에 버튼을 넣지 않는다). 비어 있으면 «+ 일정 넣기» 한 줄.
 */
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { eventTint } from '@/lib/eventColor';
import { CRAYON } from '@/constants/coupleTheme';

/** 홈에 보일 최대 줄 수 — 넘치면 «+N» */
export const TODAY_MAX_ROWS = 4;

/** 오늘 한 줄 */
export interface TodayItem {
  key: string;
  /** 'HH:MM' — 하루 종일 일정·할 일은 null */
  time: string | null;
  title: string;
  /** 누가(이름) */
  who: string;
  /** true = 내가 만든 것 */
  mine: boolean;
  /** 일정에 고른 색(없으면 넣은 사람 색) */
  color?: string | undefined;
  /** 할 일이면 id(네모를 눌러 끝낸다), 일정이면 null */
  todoId: string | null;
}

export interface TodayCardProps {
  items: TodayItem[];
  /** 오늘 일정을 아직 못 읽었나 — 그동안은 «비었다»고 말하지 않고 자리만 비워 둔다 */
  loading?: boolean | undefined;
  onCompleteTodo: (todoId: string) => void;
  /** 제목·줄 글 자리를 눌렀을 때(실제 = 캘린더 · 예시 = 로그인 안내) */
  onOpen: () => void;
}

export function TodayCard({ items, loading = false, onCompleteTodo, onOpen }: TodayCardProps) {
  const { t } = useTranslation();
  const shown = items.slice(0, TODAY_MAX_ROWS);
  const more = items.length - shown.length;

  return (
    <CrayonBox seed={23} style={styles.card} testID="couple-home-today">
      <Pressable onPress={onOpen} accessibilityRole="button" testID="couple-home-today-open">
        <Text style={styles.title}>{t('couple.h_today')}</Text>
        {shown.length === 0 && <Text style={[styles.empty, styles.emptyGap]}>{loading ? ' ' : t('couple.h_today_empty')}</Text>}
      </Pressable>
      {shown.map((item) => (
        <View key={item.key} style={styles.row}>
          {item.todoId != null ? (
            <Pressable
              onPress={() => onCompleteTodo(item.todoId as string)}
              hitSlop={10}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: false }}
              accessibilityLabel={item.title}
              testID="couple-home-todo-check"
            >
              <Ionicons name="square-outline" size={20} color={CRAYON.ink} />
            </Pressable>
          ) : (
            <Text style={styles.time}>{item.time ?? t('couple.h_all_day')}</Text>
          )}
          <Pressable onPress={onOpen} style={styles.rowOpen} accessibilityRole="button">
            <Text style={styles.itemTitle} numberOfLines={1}>{item.title}</Text>
            <View style={styles.who}>
              <View style={[styles.dot, { backgroundColor: eventTint(item.color, item.mine) }]} />
              <Text style={styles.whoText} numberOfLines={1}>{item.who}</Text>
            </View>
          </Pressable>
        </View>
      ))}
      {more > 0 && (
        <Pressable onPress={onOpen} accessibilityRole="button">
          <Text style={styles.more}>{`+${more}`}</Text>
        </Pressable>
      )}
    </CrayonBox>
  );
}

const styles = StyleSheet.create({
  card: { paddingHorizontal: 20, paddingVertical: 16, gap: 10 },
  title: { fontSize: 17, fontWeight: '700', color: CRAYON.ink },
  empty: { fontSize: 14, color: CRAYON.inkSub },
  emptyGap: { marginTop: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 24 },
  time: { fontSize: 14, color: CRAYON.ink, fontVariant: ['tabular-nums'], minWidth: 44 },
  rowOpen: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  itemTitle: { flex: 1, fontSize: 15, color: CRAYON.ink },
  who: { flexDirection: 'row', alignItems: 'center', gap: 5, maxWidth: 96 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  whoText: { fontSize: 13, color: CRAYON.inkSub, flexShrink: 1 },
  more: { fontSize: 13, color: CRAYON.inkSub, textAlign: 'right' },
});
