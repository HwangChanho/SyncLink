/**
 * MilestoneParty — 기념일 당일, 홈에 처음 들어왔을 때 한 번 펼쳐지는 축하 장면(12-25 LEAD «기념일에는 특별한 이펙트»).
 *
 * 색종이와 하트가 위에서 떨어지고 가운데에 «오늘은 1주년!»이 튀어나온다. 화면을 누르면 닫힌다.
 * 저절로 닫지 않는다 — 앱 잠금 화면 뒤에서 떠 있다가 못 본 채 사라지지 않게.
 *   - 상대(공간)마다 그날 기념일 하나에 한 번: 본 것을 기기에 적는다
 *   - 움직임 줄이기면 색종이가 떨어지지 않고 흩뿌려진 채 있다
 */
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing, FadeIn, FadeOut, ZoomIn, useAnimatedStyle, useReducedMotion, useSharedValue, withDelay, withTiming,
} from 'react-native-reanimated';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { HeartMark, SeatPair } from '@/components/couple/CoupleArt';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import type { Milestone } from '@/lib/coupleMilestones';
import { milestoneLabel } from '@/lib/milestoneText';

/** 본 축하를 적는 키 앞부분(+ 공간 id). 값 = 마지막으로 본 기념일 */
const SEEN_PREFIX = '@uriharu/milestone-party/';
/** 색종이 조각 수 · 한 조각이 떨어지는 시간(ms) */
const PIECES = 26;
const FALL_MS = 2600;
const COLORS = [CRAYON.coral, CRAYON.butter, CRAYON.sky] as const;

export interface MilestonePartyProps {
  spaceId: string;
  /** 다음 기념일 — 오늘이 아니면 아무것도 안 한다 */
  milestone: Milestone | null;
  myName: string;
  /** 상대 이름 — 아직 없으면 null */
  partnerName: string | null;
}

export function MilestoneParty({ spaceId, milestone, myName, partnerName }: MilestonePartyProps) {
  const { t } = useTranslation();
  /** 펼친 장면의 글 — null 이면 닫힘 */
  const [title, setTitle] = useState<string | null>(null);
  const today = milestone?.daysLeft === 0 ? milestone : null;
  const label = today ? milestoneLabel(today, t) : null;
  // 언어가 바뀌어도 같은 기념일이면 다시 펼치지 않게, 보이는 글이 아닌 값으로 적는다
  const mark = today ? `${today.date}:${today.kind}:${today.title ?? today.n}` : null;

  // 홈이 보일 때만 — 다른 탭 뒤에서 혼자 펼쳐지지 않는다
  useFocusEffect(useCallback(() => {
    if (!mark || !label) return undefined;
    let left = false;
    void (async () => {
      const key = SEEN_PREFIX + spaceId;
      if (await AsyncStorage.getItem(key) === mark || left) return;
      await AsyncStorage.setItem(key, mark);
      if (left) return;
      setTitle(t('couple.h_today_is', { label }));
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    })().catch(() => undefined);
    return () => { left = true; };
  }, [mark, label, spaceId, t]));

  if (title === null) return null;
  return (
    <Animated.View entering={FadeIn.duration(220)} exiting={FadeOut.duration(280)} style={styles.overlay} testID="couple-milestone-party">
      <Pressable style={StyleSheet.absoluteFill} onPress={() => setTitle(null)} accessibilityRole="button" accessibilityLabel={`${title} ${t('couple.close')}`}>
        <Confetti />
        <View style={styles.center}>
          <Animated.View entering={ZoomIn.springify().duration(520).dampingRatio(0.55)} style={styles.pop}>
            {partnerName !== null ? (
              <SeatPair size={104} left={{ label: myName, color: CRAYON.butter }} right={{ label: partnerName, color: CRAYON.sky }} />
            ) : <HeartMark size={104} />}
            <Text style={styles.title} accessibilityRole="header">{title}</Text>
          </Animated.View>
        </View>
      </Pressable>
    </Animated.View>
  );
}

/** 떨어지는 색종이·하트 */
function Confetti() {
  const { width, height } = useWindowDimensions();
  const still = useReducedMotion();
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {Array.from({ length: PIECES }, (_, i) => <Piece key={i} index={i} width={width} height={height} still={still} />)}
    </View>
  );
}

function Piece({ index, width, height, still }: { index: number; width: number; height: number; still: boolean }) {
  // 자리·속도는 번호로 정한다(두 값이 서로 얽히지 않는 배수로 흩는다 — 얽히면 한 줄로 늘어선다) — 난수를 쓰지 않아 다시 그려도 같다
  const spread = (index * 0.7549) % 1;
  const drop = (index * 0.5698) % 1;
  // 0 = 화면 위 · 1 = 멎는 자리
  const fall = useSharedValue(still ? 1 : 0);
  useEffect(() => {
    if (!still) fall.value = withDelay(index * 45, withTiming(1, { duration: FALL_MS, easing: Easing.out(Easing.quad) }));
  }, [still, index, fall]);

  // 가운데 글을 가리지 않게 화면 위 3분의 1이나 아래 3분의 1에서 멎는다
  const rest = height * (index % 2 ? 0.04 + drop * 0.24 : 0.66 + drop * 0.24);
  const turn = (index % 2 ? 1 : -1) * (120 + drop * 240);
  const style = useAnimatedStyle(() => ({
    transform: [
      { translateY: -60 + (rest + 60) * fall.value },
      { translateX: Math.sin(fall.value * Math.PI * 2 + index) * 14 },
      { rotate: `${turn * fall.value}deg` },
    ],
  }));
  const color = COLORS[index % COLORS.length] ?? CRAYON.coral;
  return (
    <Animated.View style={[styles.piece, { left: 12 + spread * (width - 48) }, style]}>
      {index % 3 === 0
        ? <HeartMark size={22 + (index % 4) * 4} color={color} />
        : <View style={[styles.paper, { backgroundColor: color }]} />}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(251,244,232,0.95)', zIndex: 40 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24 },
  pop: { alignItems: 'center', gap: 18 },
  title: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 40, color: CRAYON.ink, textAlign: 'center' },
  piece: { position: 'absolute', top: 0 },
  paper: { width: 10, height: 16, borderRadius: 2 },
});
