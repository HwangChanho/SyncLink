/**
 * MonthList — 달력 아래 «이 달 일정» 카드(12-30 LEAD «탭 안 해도 한눈에»).
 * 이 달의 일정·할 일을 날짜 순서로 모두 보인다. 이어진 일정은 한 줄(«5–8»). 비어 있으면 카드도 없다.
 */
import { StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CRAYON } from '@/constants/coupleTheme';
import { CalendarRow, type CalendarItem, type CalendarRowActions } from './CalendarRow';

export function MonthList({ items, ...actions }: { items: CalendarItem[] } & CalendarRowActions) {
  const { t } = useTranslation();
  if (items.length === 0) return null;
  return (
    <CrayonBox seed={33} style={styles.card} testID="couple-cal-month-list">
      <Text style={styles.title} accessibilityRole="header">{t('couple.c_month_list')}</Text>
      {items.map((item) => <CalendarRow key={item.key} item={item} {...actions} />)}
    </CrayonBox>
  );
}

const styles = StyleSheet.create({
  card: { paddingHorizontal: 18, paddingVertical: 12 },
  title: { fontSize: 15, fontWeight: '700', color: CRAYON.ink, paddingVertical: 4 },
});
