/**
 * CalendarDemo — 둘러보기(로그인 안 함) 사람에게 보이는 «예시» 둘의 캘린더.
 *
 * LEAD 12-21 두 결정을 잇는다: 둘러보기 = «예시 커플 화면»(홈·질문·사진과 같은 방식) ·
 * 캘린더 = «달 한 장». 이번 달에 견본 점·사진 칸·기념일(예시 사귄 날 기준)을 넣고, 오늘 카드에 두 줄.
 * 무엇을 눌러도 로그인 안내 시트(퍼널 login_prompt:couple_calendar).
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CoupleCalendarView } from '@/components/couple/calendar/CoupleCalendarView';
import type { CalendarItem } from '@/components/couple/calendar/CalendarRow';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CRAYON } from '@/constants/coupleTheme';
import { gridWeeks, milestoneLabel } from '@/lib/coupleCalendar';
import { demoPhotoDates, demoStartedOn } from '@/lib/coupleDemo';
import { formatLocalDate } from '@/lib/coupleDays';
import { milestonesInMonth } from '@/lib/coupleMilestones';
import { useLoginPromptStore } from '@/stores/loginPromptStore';
import { DEMO_PHOTO_URLS } from './demoPhotos';

/** 견본 점 — 오늘에서 며칠 떨어진 날에 누가 넣었나(이번 달 밖이면 안 보인다) */
const DEMO_DOTS: { offset: number; me: boolean; partner: boolean }[] = [
  { offset: 0, me: true, partner: true },
  { offset: -3, me: true, partner: false },
  { offset: -9, me: false, partner: true },
  { offset: -12, me: true, partner: true },
  { offset: 4, me: false, partner: true },
  { offset: 6, me: true, partner: false },
];

export function CalendarDemo() {
  const { t, i18n } = useTranslation();
  const openPrompt = useLoginPromptStore((s) => s.open);
  /** 무엇을 눌러도 — 로그인 안내 */
  const prompt = () => openPrompt('couple_calendar', t('couple.demo_prompt'));

  // 견본 값 — 화면이 열릴 때 한 번(오늘 기준 이번 달)
  const demo = useMemo(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month0 = now.getMonth();
    const inMonth = (key: string) => key.startsWith(formatLocalDate(now).slice(0, 7));
    const dayKey = (offset: number) => formatLocalDate(new Date(year, month0, now.getDate() + offset));

    const dots: Record<string, string[]> = {};
    for (const d of DEMO_DOTS) {
      const key = dayKey(d.offset);
      if (inMonth(key)) dots[key] = [...(d.me ? [CRAYON.coral] : []), ...(d.partner ? [CRAYON.sky] : [])];
    }
    const covers: Record<string, string | null> = {};
    demoPhotoDates(now, 3).forEach((key, i) => { if (inMonth(key)) covers[key] ??= DEMO_PHOTO_URLS[i] ?? null; });

    const raw = milestonesInMonth(demoStartedOn(now), [], year, month0);
    return { year, month0, todayKey: formatLocalDate(now), dots, covers, raw };
  }, []);

  const marks = Object.fromEntries(Object.entries(demo.raw).map(([k, m]) => [k, milestoneLabel(m, t)]));
  const items: CalendarItem[] = [
    { key: 'demo-dinner', when: null, color: null, time: '19:00', title: t('auth.guest.demo_dinner'), mine: true, eventId: 'demo', todoId: null, done: false },
    { key: 'demo-movie', when: null, color: null, time: null, title: t('auth.guest.demo_movie'), mine: false, eventId: null, todoId: 'demo', done: false },
  ];
  const monthTitle = new Intl.DateTimeFormat(i18n.language, { year: 'numeric', month: 'long' })
    .format(new Date(demo.year, demo.month0, 1));
  const dayTitle = new Intl.DateTimeFormat(i18n.language, { month: 'long', day: 'numeric', weekday: 'short' })
    .format(new Date());

  return (
    <CoupleCalendarView
      monthTitle={monthTitle}
      monthItems={[]}
      onPrev={prompt}
      onNext={prompt}
      badge={(
        <View style={styles.badgeRow}>
          <View style={styles.badge} testID="couple-calendar-demo-badge">
            <Text style={styles.badgeText}>{t('auth.guest.demo_badge')}</Text>
          </View>
        </View>
      )}
      grid={{
        weeks: gridWeeks(demo.year, demo.month0), month: demo.todayKey.slice(0, 7), todayKey: demo.todayKey, selectedKey: demo.todayKey,
        dots: demo.dots, bars: [], covers: demo.covers, marks, onSelect: prompt,
      }}
      day={{
        title: dayTitle, mark: marks[demo.todayKey] ?? null, items,
        onAddEvent: prompt, onAddTodo: prompt, onOpenEvent: prompt, onToggleTodo: prompt, onEditTodo: prompt,
      }}
      afterDay={(
        <View style={styles.cta}>
          <CrayonButton label={t('couple.demo_calendar_cta')} onPress={prompt} testID="couple-calendar-demo-cta" />
        </View>
      )}
    />
  );
}

const styles = StyleSheet.create({
  badgeRow: { alignItems: 'flex-start', paddingTop: 12 },
  badge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12, backgroundColor: CRAYON.highlight },
  badgeText: { fontSize: 12, fontWeight: '700', color: CRAYON.ink },
  cta: { width: '75%', alignSelf: 'center', marginTop: 8 },
});
