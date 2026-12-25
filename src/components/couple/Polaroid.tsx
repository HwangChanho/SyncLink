/**
 * Polaroid — 크레용 다이어리의 사진 한 장(흰 테두리 + 아래 손글씨 + 살짝 기울임 + 테이프)(2.0).
 * 홈 «최근 사진» 카드와 사진 탭(줄에 걸린 사진 PhotoLine · 빈 화면)에서 쓴다.
 *
 * 사진이 없으면 버터→하늘 두 색 면으로 «빈 사진»을 그린다(시안의 그라데이션 자리 — 그라데이션 의존성은 쓰지 않는다).
 */
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Text } from '@/components/common/AppText';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';

export interface PolaroidProps {
  /** 표시용 URL(서명 URL) — 없으면 빈 사진 */
  uri?: string | null | undefined;
  /** 이미지 캐시 열쇠(저장 경로) — 서명 URL 이 바뀌어도 다시 받지 않게 */
  cacheKey?: string | undefined;
  /** 아래 손글씨(«12/14» 등) */
  caption?: string;
  /** 손글씨를 흐리게(아직 메모가 없을 때의 안내) */
  faint?: boolean;
  /** 사진 왼쪽 아래에 찍는 글(«12/14») */
  stamp?: string | undefined;
  /** 사진 면 한 변(px) */
  size?: number;
  /** 기울기(도) */
  tilt?: number;
  /** 위쪽 테이프 */
  tape?: boolean;
  /** 빈 사진 색(위·아래 두 면) */
  emptyColors?: [string, string];
}

export function Polaroid({
  uri, cacheKey, caption, faint = false, stamp, size = 120, tilt = 0, tape = false, emptyColors = [CRAYON.coral, CRAYON.butter],
}: PolaroidProps) {
  return (
    <View style={[styles.frame, { transform: [{ rotate: `${tilt}deg` }] }]}>
      {uri ? (
        <Image
          source={cacheKey ? { uri, cacheKey } : { uri }}
          style={{ width: size, height: size }}
          contentFit="cover"
          transition={150}
          accessibilityIgnoresInvertColors
        />
      ) : (
        <View style={{ width: size, height: size }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <View style={[styles.half, { backgroundColor: emptyColors[0] }]} />
          <View style={[styles.half, { backgroundColor: emptyColors[1] }]} />
        </View>
      )}
      {stamp && <Text style={[styles.stamp, { top: size - 18 }]}>{stamp}</Text>}
      <Text style={[styles.caption, { width: size }, faint && styles.faint]} numberOfLines={1}>{caption ?? ' '}</Text>
      {tape && <View style={styles.tape} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" />}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    backgroundColor: '#FFFFFF',
    padding: 8,
    paddingBottom: 4,
    borderRadius: 4,
    // 종이 위에 놓인 느낌의 옅은 그림자(웹은 boxShadow 로 바뀐다)
    shadowColor: CRAYON.ink,
    shadowOpacity: 0.14,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  half: { flex: 1, opacity: 0.55 },
  caption: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 15, color: CRAYON.ink, textAlign: 'center', marginTop: 4 },
  faint: { color: CRAYON.inkSub },
  stamp: {
    position: 'absolute', left: 14, fontFamily: CRAYON_DISPLAY_FONT, fontSize: 16, lineHeight: 20, color: '#FFFFFF',
    textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 },
  },
  tape: {
    position: 'absolute', top: -8, left: '30%', width: '40%', height: 16,
    backgroundColor: CRAYON.butter, opacity: 0.7, transform: [{ rotate: '-6deg' }],
  },
});
