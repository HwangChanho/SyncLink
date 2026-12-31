/**
 * GuideArt — 첫 안내에서 움직이는 그림 조각. 자리는 모두 «무대» 좌표(300×540)이고 시계 t(ms)로만 정한다.
 *   - Pop    : 톡 붙는 조각(원하면 나중에 사라진다)
 *   - Trace  : 크레용 선이 그어지는 모습
 *   - Hand   : 가리키는 손(누를 때 살짝 작아지고 물결이 퍼진다 · 크레용을 쥘 수 있다)
 * 얼굴·캐릭터는 그리지 않는다(LEAD 기각 이력). 손은 이 앱에서 새로 그린 선 그림이다.
 */
import { type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedProps, useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { CRAYON } from '@/constants/coupleTheme';
import { pop, seg, track, type HandLine } from '@/lib/guideMotion';

/** 무대 크기 — 화면에는 통째로 줄이거나 늘려 놓는다 */
export const STAGE = { w: 300, h: 540 } as const;

const AnimatedPath = Animated.createAnimatedComponent(Path);

/** at 에 톡 나타나 있다가 until(있으면)부터 0.2초에 걸쳐 사라진다 */
export function Pop({ t, at, until, x, y, w, h, children }: {
  t: SharedValue<number>; at: number; until?: number; x: number; y: number; w: number; h: number; children: ReactNode;
}) {
  const style = useAnimatedStyle(() => ({
    opacity: seg(t.value, at, at + 120) * (until === undefined ? 1 : 1 - seg(t.value, until, until + 200)),
    transform: [{ scale: pop(t.value, at) }],
  }));
  return <Animated.View style={[styles.item, styles.center, { left: x, top: y, width: w, height: h }, style]}>{children}</Animated.View>;
}

/** 선이 from~to 사이에 그어진다 */
export function Trace({ t, line, from, to, color = CRAYON.ink, width = 4 }: {
  t: SharedValue<number>; line: HandLine; from: number; to: number; color?: string; width?: number;
}) {
  const { d, length } = line;
  const props = useAnimatedProps(() => {
    const p = seg(t.value, from, to);
    // 시작 전에는 둥근 끝이 점으로 찍히지 않게 숨긴다
    return { strokeDashoffset: length * (1 - p), strokeOpacity: p > 0 ? 1 : 0 };
  });
  return (
    <Svg width={STAGE.w} height={STAGE.h} style={styles.item}>
      <AnimatedPath
        d={d}
        stroke={color}
        strokeWidth={width}
        strokeLinecap="round"
        strokeLinejoin="round"
        fill="none"
        strokeDasharray={[length, length]}
        animatedProps={props}
      />
    </Svg>
  );
}

/** 손의 시각표 — 시각마다 손가락 끝(또는 크레용 끝)의 자리 */
export interface HandPath {
  at: readonly number[];
  x: readonly number[];
  y: readonly number[];
  /** 선을 따라 그릴 때 — 고른 빠르기 */
  even?: boolean;
}

/** 손 그림 둘레 여백 — 폰에서는 그림 밖으로 나간 크레용이 잘린다 */
const PAD = 28;
/** 손가락 끝이 그림 안에서 놓이는 자리 */
const TIP = { x: 21 + PAD, y: 4 + PAD } as const;
/** 크레용을 쥐면 끝이 이만큼 왼쪽 위로 나온다 */
const CRAYON_REACH = 24;

/**
 * 가리키는 손. show~hide 동안 보인다.
 * @param taps - 누르는 시각들(그때 손이 살짝 눌리고 물결이 한 번 퍼진다)
 * @param holding - 쥔 크레용 색(없으면 맨손)
 */
export function Hand({ t, path, show, hide, taps = [], holding }: {
  t: SharedValue<number>; path: HandPath; show: number; hide: number; taps?: readonly number[]; holding?: string;
}) {
  const { at, x, y, even = false } = path;
  const reach = holding ? CRAYON_REACH : 0;
  const style = useAnimatedStyle(() => {
    let press = 0;
    for (const tap of taps) press = Math.max(press, seg(t.value, tap - 140, tap) - seg(t.value, tap + 60, tap + 220));
    return {
      opacity: seg(t.value, show, show + 200) - seg(t.value, hide, hide + 200),
      transform: [
        { translateX: track(t.value, at, x, even) - TIP.x + reach },
        { translateY: track(t.value, at, y, even) - TIP.y + reach },
        { scale: 1 - 0.12 * press },
      ],
    };
  });
  return (
    <>
      {taps.map((tap) => <Ripple key={tap} t={t} at={tap} path={path} />)}
      <Animated.View style={[styles.item, styles.hand, style]}>
        <Svg width={72 + PAD} height={84 + PAD} viewBox={`${-PAD} ${-PAD} ${72 + PAD} ${84 + PAD}`}>
          {holding && (
            <Path d="M-3 -20 L9 -17 L42 16 L33 25 L0 -8 Z M9 -17 L0 -8" fill={holding} stroke={CRAYON.ink} strokeWidth={2} strokeLinejoin="round" />
          )}
          <Path
            d="M15 40 L15 10 C15 2 27 2 27 10 L27 29 C28 23 38 24 38 31 C40 26 49 28 49 35 C52 31 60 33 60 41 L60 54 C60 66 54 74 49 80 L25 80 C20 70 11 62 5 53 C1 46 8 41 13 47 L15 49 Z"
            fill={CRAYON.card}
            stroke={CRAYON.ink}
            strokeWidth={3}
            strokeLinejoin="round"
            strokeLinecap="round"
          />
          <Path d="M27 29 L27 43 M38 32 L38 45 M49 36 L49 47" stroke={CRAYON.ink} strokeWidth={2.4} strokeLinecap="round" fill="none" />
        </Svg>
      </Animated.View>
    </>
  );
}

/** 누른 자리에서 퍼지는 물결 */
function Ripple({ t, at, path }: { t: SharedValue<number>; at: number; path: HandPath }) {
  const x = track(at, path.at, path.x);
  const y = track(at, path.at, path.y);
  const style = useAnimatedStyle(() => {
    const p = seg(t.value, at, at + 420);
    return { opacity: p > 0 && p < 1 ? 0.5 * (1 - p) : 0, transform: [{ scale: 0.4 + p }] };
  });
  return <Animated.View style={[styles.item, styles.ripple, { left: x - 22, top: y - 22 }, style]} />;
}

/** 글 대신 낙서 줄 — 폭의 목록만큼 */
export function Scribble({ widths, color = CRAYON.ink }: { widths: readonly number[]; color?: string }) {
  return (
    <View style={styles.scribble}>
      {widths.map((w, i) => (
        <Svg key={i} width={w} height={8}>
          <Path d={`M3 4 Q${w * 0.25} 1 ${w * 0.5} 4 T${w - 3} 4`} stroke={color} strokeWidth={3} strokeLinecap="round" fill="none" />
        </Svg>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  item: { position: 'absolute', left: 0, top: 0 },
  center: { alignItems: 'center', justifyContent: 'center' },
  // 손가락 끝을 축으로 눌린다
  hand: { width: 72 + PAD, height: 84 + PAD, transformOrigin: `${TIP.x}px ${TIP.y}px` },
  ripple: { width: 44, height: 44, borderRadius: 22, borderWidth: 3, borderColor: CRAYON.ink },
  scribble: { gap: 8 },
});
