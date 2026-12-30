/**
 * 누가 할까 — 화살을 돌려 둘 중 한 사람을 고른다(설거지·커피 심부름 정하기). 누르면 바로 돈다.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Text } from '@/components/common/AppText';
import { Seat } from '@/components/couple/CoupleArt';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonScreen } from '@/components/couple/CrayonScreen';
import { SpinArt } from '@/components/couple/play/PlayArt';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { usePairNames } from '@/hooks/usePairNames';

/** 도는 시간(ms) · 바퀴 수 */
const SPIN_MS = 2600;
const TURNS = 5;

export default function WhoScreen() {
  const { t } = useTranslation();
  const names = usePairNames();
  const still = useReducedMotion();
  const angle = useSharedValue(0);
  const arrow = useAnimatedStyle(() => ({ transform: [{ rotate: `${angle.value}deg` }] }));
  const [spinning, setSpinning] = useState(false);
  const [picked, setPicked] = useState<0 | 1 | null>(null);

  const land = (who: 0 | 1) => {
    setSpinning(false);
    setPicked(who);
    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
  };
  const spin = () => {
    if (spinning) return;
    const who = Math.random() < 0.5 ? 0 : 1;
    // 왼쪽 = -90도, 오른쪽 = 90도. 매번 조금 비껴 멈춘다
    const stop = (who === 0 ? -90 : 90) + (Math.random() * 50 - 25);
    if (still) { angle.value = stop; land(who); return; }
    setSpinning(true);
    setPicked(null);
    angle.value = angle.value % 360;
    angle.value = withTiming(360 * TURNS + stop, { duration: SPIN_MS, easing: Easing.out(Easing.cubic) }, (finished) => {
      if (finished) scheduleOnRN(land, who);
    });
  };

  return (
    <CrayonScreen title={t('couple.pl_who')} testID="couple-who">
      <Pressable onPress={spin} style={styles.board} accessibilityRole="button" accessibilityLabel={t('couple.pl_spin')}>
        <View style={picked === 1 && styles.dim}><Seat label={names[0]} color={CRAYON.butter} size={92} /></View>
        <Animated.View style={arrow}><SpinArt size={108} /></Animated.View>
        <View style={picked === 0 && styles.dim}><Seat label={names[1]} color={CRAYON.sky} size={92} /></View>
      </Pressable>
      <Text style={styles.result} accessibilityLiveRegion="polite" testID="couple-who-result">
        {picked === null ? ' ' : t('couple.pl_who_result', { name: names[picked] })}
      </Text>
      <CrayonButton label={t(picked === null ? 'couple.pl_spin' : 'couple.pl_again')} onPress={spin} disabled={spinning} testID="couple-who-spin" />
    </CrayonScreen>
  );
}

const styles = StyleSheet.create({
  board: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 56 },
  dim: { opacity: 0.35 },
  result: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 32, color: CRAYON.ink, textAlign: 'center', minHeight: 44 },
});
