/**
 * PhotoLine — 줄 하나에 집게로 걸린 폴라로이드 두 장(사진 탭 한 줄, 12-25 LEAD «폴라로이드처럼 걸리고 밑에 메모»).
 *
 * 줄은 화면 기둥 끝까지 살짝 처져 있고, 사진은 집게를 축으로 조금씩 기울어 있다(기울기는 사진 id 로 정해 다시 그려도 같다).
 * 방금 올린 사진은 걸리면서 한 번 흔들린다(움직임 줄이기면 그냥 나타난다).
 */
import { useEffect } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { CRAYON } from '@/constants/coupleTheme';
import { Polaroid } from './Polaroid';

/** 두 장 사이 · 폴라로이드 흰 테두리(좌우 합) · 기둥 좌우 여백(사진 탭과 같다) */
const GAP = 16;
const FRAME = 16;
const SIDE = 20;
/** 줄 양끝 높이와 가운데 처짐 */
const ROPE_TOP = 5;
const ROPE_SAG = 16;
/** 한 줄에 거는 장수 */
export const PER_LINE = 2;
/** 걸린 사진이 흔들리다 멎는 스프링(기본 질량 함정 때문에 duration + dampingRatio 로 적는다) */
const SWING = { duration: 1100, dampingRatio: 0.22 } as const;

export interface HungPhoto {
  id: string;
  /** 표시용 주소 — 없으면 빈 사진 */
  url: string | null;
  cacheKey?: string | undefined;
  /** 찍은 날 'YYYY-MM-DD' */
  takenOn: string;
  /** 아래 메모 — 없으면 null */
  caption: string | null;
  /** 메모가 없을 때 흐리게 보일 글(내 사진 = «메모 쓰기») */
  hint?: string | undefined;
  /** 방금 올린 사진 */
  fresh?: boolean | undefined;
}

/** 'YYYY-MM-DD' → '12/14' */
export const shortDate = (value: string) => `${Number(value.slice(5, 7))}/${Number(value.slice(8, 10))}`;

/** 사진 id → 기울기(-3 ~ 3도, 0 은 피한다) */
function tiltOf(id: string): number {
  let sum = 0;
  for (const c of id) sum = (sum * 31 + c.charCodeAt(0)) % 997;
  return (sum % 2 ? 1 : -1) * (1 + (sum % 21) / 10);
}

/**
 * @param photos - 걸 사진(최대 PER_LINE 장)
 * @param width  - 기둥 안쪽 폭(px)
 * @param onOpen - 사진을 눌렀을 때. 없으면 누를 수 없다(둘러보기 예시)
 */
export function PhotoLine({ photos, width, onOpen }: {
  photos: readonly HungPhoto[];
  width: number;
  onOpen?: ((id: string) => void) | undefined;
}) {
  const rope = width + SIDE * 2;
  const size = Math.floor((width - GAP) / PER_LINE) - FRAME;
  return (
    <View style={styles.line}>
      <Svg width={rope} height={ROPE_TOP + ROPE_SAG} style={styles.rope} pointerEvents="none">
        <Path
          d={`M0 ${ROPE_TOP} Q${rope / 2} ${ROPE_TOP + ROPE_SAG} ${rope} ${ROPE_TOP}`}
          stroke={CRAYON.inkSub} strokeWidth={1.6} fill="none" strokeLinecap="round"
        />
      </Svg>
      {photos.map((p) => <Hung key={p.id} photo={p} size={size} onOpen={onOpen} />)}
    </View>
  );
}

function Hung({ photo, size, onOpen }: { photo: HungPhoto; size: number; onOpen?: ((id: string) => void) | undefined }) {
  const still = useReducedMotion();
  const tilt = tiltOf(photo.id);
  const swing = !!photo.fresh && !still;
  const angle = useSharedValue(swing ? tilt + 14 : tilt);
  useEffect(() => { if (swing) angle.value = withSpring(tilt, SWING); }, [swing, tilt, angle]);
  const turn = useAnimatedStyle(() => ({ transform: [{ rotate: `${angle.value}deg` }] }));

  const body = (
    <Animated.View style={[styles.hung, turn]}>
      <Polaroid
        uri={photo.url}
        cacheKey={photo.cacheKey}
        size={size}
        stamp={shortDate(photo.takenOn)}
        caption={photo.caption ?? photo.hint ?? ' '}
        faint={photo.caption === null}
      />
      <View style={styles.clip} />
    </Animated.View>
  );
  if (!onOpen) return body;
  return (
    <Pressable
      onPress={() => onOpen(photo.id)}
      style={({ pressed }) => pressed && styles.pressed}
      accessibilityRole="imagebutton"
      accessibilityLabel={[photo.takenOn, photo.caption].filter(Boolean).join(', ')}
      testID="couple-photo-cell"
    >
      {body}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: 'row', gap: GAP, paddingTop: 16, marginBottom: 20 },
  rope: { position: 'absolute', top: 0, left: -SIDE },
  hung: { transformOrigin: 'top center' },
  pressed: { opacity: 0.7 },
  // 나무 집게 — 줄에 물려 사진 위 가운데
  clip: {
    position: 'absolute', top: -10, left: '50%', marginLeft: -5, width: 10, height: 22, borderRadius: 3,
    backgroundColor: CRAYON.envelopeFlap, borderWidth: 1.4, borderColor: CRAYON.ink,
    // Android 는 elevation 이 큰 쪽을 위에 그린다 — 폴라로이드(2)보다 높아야 사진 뒤로 안 깔린다
    elevation: 3,
  },
});
