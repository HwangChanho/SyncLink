/**
 * DrawingView — 그림 한 장 그리기(낙서장 칸 · 크게 보기 · 캔버스에 이미 그은 획).
 * 획이 바뀌지 않으면 다시 그리지 않는다 — 캔버스에서 새 획을 긋는 동안 앞의 획들이 가만히 있는다.
 */
import { memo } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import Svg, { Path } from 'react-native-svg';
import { CRAYON } from '@/constants/coupleTheme';
import { DRAW_COLORS, DRAW_SIZE, DRAW_WIDTHS, strokePath, type Stroke } from '@/lib/drawing';

/** 사진 위 획의 흰 테두리 굵기(한쪽, 좌표 칸 기준) — 어떤 사진 위에서도 다섯 색이 보이게 */
const HALO = 7;

/** 획 하나 — 끝과 꺾임을 둥글게. halo = 획 대신 그 밑에 깔 흰 테두리 */
export function StrokePath({ stroke, halo = false }: { stroke: Stroke; halo?: boolean }) {
  const width = DRAW_WIDTHS[stroke.w] ?? DRAW_WIDTHS[1];
  return (
    <Path
      d={strokePath(stroke.p)}
      stroke={halo ? '#FFFFFF' : DRAW_COLORS[stroke.c] ?? CRAYON.ink}
      strokeWidth={halo ? width + HALO * 2 : width}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  );
}

function DrawingViewImpl({ strokes, size, halo = false }: { strokes: Stroke[]; size: number; /** 사진 위인가 — 흰 테두리를 깐다 */ halo?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${DRAW_SIZE} ${DRAW_SIZE}`} pointerEvents="none">
      {/* 테두리를 모두 깐 뒤 획을 얹는다 — 겹친 곳에서 앞 획이 끊겨 보이지 않게 */}
      {halo && strokes.map((s, i) => <StrokePath key={`h${i}`} stroke={s} halo />)}
      {strokes.map((s, i) => <StrokePath key={i} stroke={s} />)}
    </Svg>
  );
}

export const DrawingView = memo(DrawingViewImpl);

/** 바탕 사진 — 정사각형에 꽉 차게(가운데를 남기고 자른다). 두 폰에서 같은 자리가 보인다 */
export function DrawingPhoto({ photo, size }: { photo: { url: string | null; storagePath: string }; size: number }) {
  if (!photo.url) return null;
  return (
    <Image
      source={{ uri: photo.url, cacheKey: photo.storagePath }}
      style={[StyleSheet.absoluteFill, { width: size, height: size }]}
      contentFit="cover"
      transition={150}
      accessibilityIgnoresInvertColors
    />
  );
}

/** 보낸 그림 한 장 — 바탕 사진이 있으면 그 위에 */
export function SentDrawing({ drawing, size }: { drawing: { strokes: Stroke[]; photo: { url: string | null; storagePath: string } | null }; size: number }) {
  return (
    <View style={{ width: size, height: size }}>
      {drawing.photo && <DrawingPhoto photo={drawing.photo} size={size} />}
      {/* 사진이 떠 있는 층(absolute)이라 획도 같은 층에 두어야 사진 위로 온다 */}
      <View style={StyleSheet.absoluteFill}>
        <DrawingView strokes={drawing.strokes} size={size} halo={drawing.photo?.url != null} />
      </View>
    </View>
  );
}
