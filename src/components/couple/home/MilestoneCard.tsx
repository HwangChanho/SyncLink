/**
 * MilestoneCard — 둘의 홈 디데이 카드(시안 mock-crayon «1주년까지 D-53»). 고정한 것이 지난 날이면 «첫 여행 D+120».
 *
 * 한 줄 제목(형광펜) + 오른쪽 D-N → 진행 막대(처음 보일 때 차오른다) → 그날 날짜.
 * 누르면 기념일 화면(직접 넣기)이 열린다. 오늘이 그날이면 버터색 바탕에 하트와 «오늘은 ○○!»(D-0·막대 대신).
 */
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { HeartMark } from '@/components/couple/CoupleArt';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { formatDay } from '@/lib/coupleDays';
import { ddayText, type Milestone } from '@/lib/coupleMilestones';
import { milestoneLabel } from '@/lib/milestoneText';

/** 막대가 차오르는 시간(ms) */
const FILL_MS = 700;

export function MilestoneCard({ milestone, onOpen }: { milestone: Milestone; onOpen: () => void }) {
  const { t, i18n } = useTranslation();
  const label = milestoneLabel(milestone, t);
  const isToday = milestone.daysLeft === 0;

  // 막대 — 폭을 재서 px 로 채운다(퍼센트 문자열 애니메이션은 웹·네이티브 동작이 달라 피한다)
  const [trackW, setTrackW] = useState(0);
  const fill = useSharedValue(0);
  useEffect(() => {
    if (trackW > 0 && milestone.progress != null) {
      fill.value = withTiming(trackW * milestone.progress, { duration: FILL_MS });
    }
  }, [trackW, milestone.progress, fill]);
  const fillStyle = useAnimatedStyle(() => ({ width: fill.value }));

  return (
    <Pressable onPress={onOpen} style={({ pressed }) => pressed && styles.pressed} accessibilityRole="button" testID="couple-home-milestone-open">
    <CrayonBox seed={21} fill={isToday ? CRAYON.highlight : CRAYON.card} style={styles.card} testID="couple-home-milestone">
      <View style={styles.row}>
        {/* 형광펜 밑줄 — 글자 아래 절반에 버터 띠 */}
        <View style={styles.titleWrap}>
          {!isToday && <View style={styles.highlight} />}
          <Text style={styles.title} numberOfLines={isToday ? 2 : 1}>
            {isToday ? t('couple.h_today_is', { label }) : milestone.daysLeft < 0 ? label : t('couple.h_until', { label })}
          </Text>
        </View>
        {isToday
          ? <View style={styles.hearts}><HeartMark size={18} /><HeartMark size={28} /></View>
          : <Text style={styles.dday}>{ddayText(milestone.daysLeft)}</Text>}
      </View>
      {!isToday && milestone.progress != null && (
        <View
          style={styles.track}
          onLayout={(e: LayoutChangeEvent) => setTrackW(Math.round(e.nativeEvent.layout.width))}
          accessibilityRole="progressbar"
          accessibilityValue={{ min: 0, max: 100, now: Math.round(milestone.progress * 100) }}
        >
          <Animated.View style={[styles.fill, fillStyle]} />
        </View>
      )}
      <Text style={[styles.date, isToday && styles.dateToday]}>{formatDay(milestone.date, i18n.language)}</Text>
    </CrayonBox>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  card: { paddingHorizontal: 20, paddingVertical: 16, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  titleWrap: { flexShrink: 1 },
  highlight: { position: 'absolute', left: -2, right: -2, bottom: 2, height: 10, backgroundColor: CRAYON.highlight, borderRadius: 3 },
  title: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 22, color: CRAYON.ink },
  // 제목이 길면(영어) 제목이 줄고 D-N 은 한 줄을 지킨다
  dday: { flexShrink: 0, fontFamily: CRAYON_DISPLAY_FONT, fontSize: 26, color: CRAYON.ink },
  track: { height: 12, borderRadius: 6, backgroundColor: CRAYON.envelope, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 6, backgroundColor: CRAYON.butter },
  date: { fontSize: 13, color: CRAYON.inkSub },
  // 버터색 바탕에서는 옅은 글이 잘 안 보인다
  dateToday: { color: CRAYON.ink },
  hearts: { flexDirection: 'row', alignItems: 'flex-end', gap: 4 },
});
