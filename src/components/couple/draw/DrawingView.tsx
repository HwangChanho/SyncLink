/**
 * DrawingView — 그림 한 장 그리기(낙서장 칸 · 크게 보기 · 캔버스에 이미 그은 획).
 * 획이 바뀌지 않으면 다시 그리지 않는다 — 캔버스에서 새 획을 긋는 동안 앞의 획들이 가만히 있는다.
 */
import { memo } from 'react';
import Svg, { Path } from 'react-native-svg';
import { CRAYON } from '@/constants/coupleTheme';
import { DRAW_COLORS, DRAW_SIZE, DRAW_WIDTHS, strokePath, type Stroke } from '@/lib/drawing';

/** 획 하나 — 끝과 꺾임을 둥글게 */
export function StrokePath({ stroke }: { stroke: Stroke }) {
  return (
    <Path
      d={strokePath(stroke.p)}
      stroke={DRAW_COLORS[stroke.c] ?? CRAYON.ink}
      strokeWidth={DRAW_WIDTHS[stroke.w] ?? DRAW_WIDTHS[1]}
      strokeLinecap="round"
      strokeLinejoin="round"
      fill="none"
    />
  );
}

function DrawingViewImpl({ strokes, size }: { strokes: Stroke[]; size: number }) {
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${DRAW_SIZE} ${DRAW_SIZE}`} pointerEvents="none">
      {strokes.map((s, i) => <StrokePath key={i} stroke={s} />)}
    </Svg>
  );
}

export const DrawingView = memo(DrawingViewImpl);
