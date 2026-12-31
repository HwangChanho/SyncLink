/**
 * FirstGuide — 처음 켠 사람에게 한 번 보이는 그림 안내(LEAD 12-31 «온보딩 이런식으로»).
 *
 * 글로 설명하지 않고 손이 휴대폰 안에서 직접 해 보인다. 다섯 장면(웹은 넷)이 저절로 이어지고 끝나면 처음부터 다시 돈다.
 *   - 막지 않는다: «시작하기»가 처음부터 있다. 그림을 누르면 다음 장면, Android «뒤로»도 닫는다.
 *   - 움직임 줄이기: 저절로 넘어가지 않고 장면마다 멈춘 그림 한 장 — 눌러서 넘긴다.
 *   - 내 정보 «사용법 보기»로 다시 열면 단추가 «닫기»다.
 * 언제 보일지는 부르는 쪽(_layout)이 정한다. 본 기록은 onboardingStore.
 */
import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, BackHandler, Platform, Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Animated, {
  Easing, FadeOut, ReduceMotion, cancelAnimation, useReducedMotion, useSharedValue, withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { GUIDE_SCENES, nextScene } from '@/lib/guideMotion';
import { trackFunnel } from '@/services/funnelService';
import { useOnboardingStore } from '@/stores/onboardingStore';
import { STAGE } from './GuideArt';
import { GuideScene } from './GuideScenes';

/** 큰 화면에서도 이보다 크게 늘리지 않는다 */
const MAX_SCALE = 1.9;
/** 웹에는 위젯이 없다 → 위젯 놓는 장면을 뺀다 */
const SCENES = GUIDE_SCENES.filter((s) => Platform.OS !== 'web' || s.key !== 'widget');

/** @param replay - 내 정보에서 다시 연 것(기록을 남기지 않는다) */
export function FirstGuide({ replay }: { replay: boolean }) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const still = useReducedMotion();
  const close = useOnboardingStore((s) => s.close);
  const [index, setIndex] = useState(0);
  const [scale, setScale] = useState(0);
  const scene = SCENES[index] ?? GUIDE_SCENES[0];

  const next = useCallback(() => setIndex((i) => nextScene(i, SCENES.length)), []);

  /** 그림을 눌러 넘김 — 화면 읽기에는 새 장면의 글을 읽어 준다(저절로 넘어갈 때는 말을 끊지 않게 읽지 않는다) */
  const skip = () => {
    const to = SCENES[nextScene(index, SCENES.length)];
    if (to) AccessibilityInfo.announceForAccessibility(t(`couple.g_${to.key}`));
    next();
  };

  const finish = useCallback(() => {
    if (!replay) void trackFunnel('onboarding_done');
    close();
  }, [replay, close]);

  useEffect(() => {
    if (!replay) void trackFunnel('onboarding_view');
  }, [replay]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { finish(); return true; });
    return () => sub.remove();
  }, [finish]);

  /** 남은 자리에 무대가 통째로 들어가는 크기 */
  const onStage = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    setScale(Math.min(width / STAGE.w, height / STAGE.h, MAX_SCALE));
  };

  return (
    <Animated.View
      exiting={FadeOut.duration(260)}
      style={[styles.cover, { paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }]}
      accessibilityViewIsModal
      testID="first-guide"
    >
      <Pressable style={styles.stageArea} onLayout={onStage} onPress={skip} accessibilityRole="button" accessibilityLabel={t('couple.g_next')} testID="first-guide-stage">
        {scale > 0 && (
          <View style={{ width: STAGE.w * scale, height: STAGE.h * scale }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
            <View style={[styles.stage, { transform: [{ scale }] }]} pointerEvents="none">
              <PlayingScene key={scene.key} scene={scene} still={still} onEnd={next} />
            </View>
          </View>
        )}
      </Pressable>

      <View style={styles.words}>
        <Text style={styles.caption} maxFontSizeMultiplier={1.3} testID="first-guide-caption">{t(`couple.g_${scene.key}`)}</Text>
      </View>
      <View style={styles.dots}>
        {SCENES.map((s, i) => <View key={s.key} style={[styles.dot, i === index && styles.dotOn]} />)}
      </View>
      <View style={styles.button}>
        <CrayonButton label={t(replay ? 'couple.close' : 'couple.g_start')} onPress={finish} testID="first-guide-start" />
      </View>
    </Animated.View>
  );
}

/**
 * 장면 하나를 제 시계로 튼다. 장면마다 새로 끼우므로(key) 시계도 늘 0 에서 새로 시작한다
 * — 시계 하나를 돌려쓰면 넘어가는 순간 옛 장면이 처음 모습으로 깜박인다.
 */
function PlayingScene({ scene, still, onEnd }: { scene: (typeof GUIDE_SCENES)[number]; still: boolean; onEnd: () => void }) {
  const clock = useSharedValue(still ? scene.still : 0);
  useEffect(() => {
    if (still) return undefined;
    clock.value = withTiming(
      scene.ms,
      { duration: scene.ms, easing: Easing.linear, reduceMotion: ReduceMotion.Never },
      (done) => { if (done) scheduleOnRN(onEnd); },
    );
    return () => cancelAnimation(clock);
  }, [scene, still, clock, onEnd]);
  return <GuideScene scene={scene.key} t={clock} />;
}

const styles = StyleSheet.create({
  // 탭·축하 장면(50) 위, 시작 그림·오프라인 띠(100) 아래
  cover: { ...StyleSheet.absoluteFillObject, backgroundColor: CRAYON.paper, zIndex: 60, elevation: 6, alignItems: 'center' },
  stageArea: { flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  stage: { width: STAGE.w, height: STAGE.h, transformOrigin: 'top left' },
  // 두 줄 자리를 늘 비워 둔다 — 장면이 바뀔 때 그림이 위아래로 튀지 않게
  words: { minHeight: 72, justifyContent: 'center', paddingHorizontal: 16, maxWidth: 480, marginBottom: 12 },
  caption: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 27, lineHeight: 34, color: CRAYON.ink, textAlign: 'center' },
  dots: { flexDirection: 'row', gap: 8, marginBottom: 18 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: CRAYON.divider },
  dotOn: { width: 22, backgroundColor: CRAYON.coral },
  button: { alignSelf: 'center', width: '100%', maxWidth: 400, paddingHorizontal: 24 },
});
