/** 미션 카드 — 카드를 누르면 뒤집히며 데이트 미션이 하나 나온다. 한 바퀴 도는 동안 같은 카드는 다시 나오지 않는다 */
import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, { Easing, useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { Text } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonScreen } from '@/components/couple/CrayonScreen';
import { CardsArt } from '@/components/couple/play/PlayArt';
import { CRAYON } from '@/constants/coupleTheme';
import { questionFontFor } from '@/constants/fonts';
import { toQuestionLocale } from '@/lib/coupleQuestionText';
import { DATE_MISSIONS, shuffled } from '@/lib/dateMissions';

/** 반쯤 뒤집히는 시간(ms) — 옆면이 될 때 글을 바꾼다 */
const HALF_MS = 170;

export default function MissionsScreen() {
  const { t, i18n } = useTranslation();
  const locale = toQuestionLocale(i18n.language);
  const still = useReducedMotion();
  const [deck, setDeck] = useState(() => shuffled(DATE_MISSIONS.length));
  /** 지금 카드 — -1 이면 아직 뒷면 */
  const [at, setAt] = useState(-1);
  const flip = useSharedValue(0);
  const card = useAnimatedStyle(() => ({ transform: [{ perspective: 900 }, { rotateY: `${flip.value}deg` }] }));

  const next = () => {
    if (at + 1 < deck.length) setAt(at + 1);
    else { setDeck(shuffled(DATE_MISSIONS.length)); setAt(0); }
  };
  const turned = () => {
    next();
    // 반대쪽 옆면에서 이어서 펴진다 — 글이 거울로 보이지 않게
    flip.value = -90;
    flip.value = withTiming(0, { duration: HALF_MS, easing: Easing.out(Easing.quad) });
  };
  const draw = () => {
    if (still) { next(); return; }
    if (flip.value !== 0) return;
    flip.value = withTiming(90, { duration: HALF_MS, easing: Easing.in(Easing.quad) }, (finished) => {
      if (finished) scheduleOnRN(turned);
    });
  };
  const mission = DATE_MISSIONS[deck[at] ?? -1]?.[locale];

  return (
    <CrayonScreen title={t('couple.pl_mission')} testID="couple-missions">
      <Pressable onPress={draw} accessibilityRole="button" accessibilityLabel={mission ?? t('couple.pl_draw')} testID="couple-mission-card">
        <Animated.View style={card}>
          <CrayonBox seed={76} fill={mission ? CRAYON.card : CRAYON.sky} style={styles.card}>
            {mission
              ? <Text style={[styles.mission, { fontFamily: questionFontFor(locale, mission) }]} testID="couple-mission-text">{mission}</Text>
              : <CardsArt size={120} />}
          </CrayonBox>
        </Animated.View>
      </Pressable>
      <CrayonButton label={t(mission ? 'couple.pl_next_card' : 'couple.pl_draw')} onPress={draw} testID="couple-mission-draw" />
    </CrayonScreen>
  );
}

const styles = StyleSheet.create({
  card: { width: '100%', maxWidth: 300, alignSelf: 'center', aspectRatio: 0.72, alignItems: 'center', justifyContent: 'center', padding: 28, marginVertical: 16 },
  mission: { fontSize: 28, lineHeight: 38, color: CRAYON.ink, textAlign: 'center' },
});
