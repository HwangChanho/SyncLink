/**
 * 텔레파시 — 휴대폰 하나를 번갈아 들고 같은 문제 다섯 개를 고른 뒤, 몇 개나 통했는지 본다.
 * 문제는 «둘 중 하나»의 것을 섞어 쓴다(매운맛은 섞지 않는다). 저장하지 않는다.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import Animated, { FadeInRight, ReduceMotion, ZoomIn } from 'react-native-reanimated';
import { Text } from '@/components/common/AppText';
import { HeartMark, Seat } from '@/components/couple/CoupleArt';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonScreen } from '@/components/couple/CrayonScreen';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { usePairNames } from '@/hooks/usePairNames';
import { BALANCE_PAIRS, type BalancePick } from '@/lib/coupleBalance';
import { toQuestionLocale } from '@/lib/coupleQuestionText';
import { shuffled } from '@/lib/dateMissions';

/** 한 판의 문제 수 */
const ROUNDS = 5;
const newRounds = () => shuffled(BALANCE_PAIRS.length).slice(0, ROUNDS);

export default function TelepathyScreen() {
  const { t, i18n } = useTranslation();
  const names = usePairNames();
  const locale = toQuestionLocale(i18n.language);
  const [rounds, setRounds] = useState(newRounds);
  /** 두 사람이 고른 것 — 앞 사람이 다 고르면 뒷사람 */
  const [picks, setPicks] = useState<readonly BalancePick[]>([]);
  /** «○○님 차례»를 눌러 시작했나 — 휴대폰을 건네는 동안 문제가 보이지 않게 */
  const [ready, setReady] = useState(false);

  const who = picks.length < ROUNDS ? 0 : 1;
  const step = picks.length % ROUNDS;
  const done = picks.length === ROUNDS * 2;
  const labels = (i: number) => BALANCE_PAIRS[rounds[i] ?? 0]?.[locale] ?? ['', ''];

  const pick = (side: BalancePick) => {
    setPicks([...picks, side]);
    if (step === ROUNDS - 1) setReady(false);
  };
  const again = () => { setRounds(newRounds()); setPicks([]); setReady(false); };

  if (done) {
    const same = rounds.filter((_, i) => picks[i] === picks[i + ROUNDS]).length;
    return (
      <CrayonScreen title={t('couple.pl_tele')} testID="couple-telepathy">
        <Animated.View entering={ZoomIn.springify().duration(420).dampingRatio(0.8).reduceMotion(ReduceMotion.System)} style={styles.score}>
          <HeartMark size={64} />
          <Text style={styles.big} testID="couple-telepathy-score">{t('couple.pl_tele_score', { n: same, total: ROUNDS })}</Text>
        </Animated.View>
        <CrayonBox seed={74} style={styles.results}>
          {rounds.map((_, i) => {
            const a = picks[i] ?? 0, b = picks[i + ROUNDS] ?? 0;
            return (
              <View key={i} style={styles.result}>
                <Text style={styles.answer}>{labels(i)[a]}</Text>
                {a === b ? <HeartMark size={18} /> : <Text style={styles.not}>≠</Text>}
                <Text style={[styles.answer, styles.right]}>{labels(i)[b]}</Text>
              </View>
            );
          })}
        </CrayonBox>
        <CrayonButton label={t('couple.pl_again')} onPress={again} testID="couple-telepathy-again" />
      </CrayonScreen>
    );
  }

  if (!ready) {
    return (
      <CrayonScreen title={t('couple.pl_tele')} testID="couple-telepathy">
        <View style={styles.handoff}>
          <Seat label={names[who]} color={who === 0 ? CRAYON.butter : CRAYON.sky} size={120} />
          <Text style={styles.big}>{t('couple.pl_turn', { name: names[who] })}</Text>
          <Text style={styles.sub}>{t('couple.pl_tele_hide')}</Text>
        </View>
        <CrayonButton label={t('couple.pl_start')} onPress={() => setReady(true)} testID="couple-telepathy-start" />
      </CrayonScreen>
    );
  }

  return (
    <CrayonScreen title={t('couple.pl_tele')} testID="couple-telepathy">
      <Text style={styles.sub}>{`${names[who]} · ${step + 1}/${ROUNDS}`}</Text>
      <Animated.View key={picks.length} entering={FadeInRight.duration(220).reduceMotion(ReduceMotion.System)} style={styles.sides}>
        {([0, 1] as const).map((side) => (
          <Pressable key={side} onPress={() => pick(side)} style={({ pressed }) => pressed && styles.pressed} accessibilityRole="button" testID={`couple-telepathy-${side}`}>
            <CrayonBox seed={72 + side} fill={side === 0 ? CRAYON.highlight : CRAYON.card} style={styles.side}>
              <Text style={styles.sideText}>{labels(step)[side]}</Text>
            </CrayonBox>
          </Pressable>
        ))}
      </Animated.View>
    </CrayonScreen>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  big: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 32, color: CRAYON.ink, textAlign: 'center' },
  sub: { fontSize: 15, color: CRAYON.inkSub, textAlign: 'center' },
  handoff: { alignItems: 'center', gap: 14, paddingVertical: 48 },
  sides: { gap: 16, paddingTop: 12 },
  side: { minHeight: 150, alignItems: 'center', justifyContent: 'center', padding: 20 },
  sideText: { fontSize: 24, fontWeight: '700', color: CRAYON.ink, textAlign: 'center' },
  score: { alignItems: 'center', gap: 10, paddingVertical: 24 },
  results: { paddingHorizontal: 18, paddingVertical: 10 },
  result: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  answer: { flex: 1, fontSize: 15, color: CRAYON.ink },
  right: { textAlign: 'right' },
  not: { fontSize: 18, color: CRAYON.inkSub },
});
