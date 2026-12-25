/**
 * DrawCanvas — 손가락으로 그리는 정사각형 종이(시안 mock-draw ①).
 *
 * 긋는 동안에는 «지금 획» 하나만 다시 그린다(앞의 획은 DrawingView 가 그대로 둔다). 손을 떼면 점을 줄여 넘긴다.
 * 지우개는 닿은 획을 통째로 뺀다.
 */
import { useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg from 'react-native-svg';
import { DRAW_SIZE, eraseAt, simplifyPoints, type Stroke } from '@/lib/drawing';
import { DrawingView, StrokePath } from './DrawingView';

/** 지우개 반지름(좌표 칸 기준) — 손가락 끝 크기 */
const ERASER_RADIUS = 28;

export interface DrawCanvasProps {
  /** 한 변(px) */
  size: number;
  strokes: Stroke[];
  /** 색 번호. null = 지우개 */
  color: number | null;
  /** 굵기 번호 */
  width: number;
  /** 사진 위인가 — 획에 흰 테두리를 두른다 */
  halo: boolean;
  /** 긋는 중 — 손가락이 움직일 때마다 지금까지의 획(상대 화면으로 간다) */
  onLive: (stroke: Stroke) => void;
  /** 획 하나를 다 그음 */
  onStroke: (stroke: Stroke) => void;
  /** 지우개로 획이 빠짐 — first = 이번에 문지르면서 처음 빠진 것(되돌리기를 한 번으로 묶는 자리) */
  onErase: (left: Stroke[], first: boolean) => void;
}

/** 긋는 중인 획 하나 — 내 것도 상대 것도 */
export function LiveStroke({ stroke, size, halo }: { stroke: Stroke; size: number; halo: boolean }) {
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${DRAW_SIZE} ${DRAW_SIZE}`} style={StyleSheet.absoluteFill} pointerEvents="none">
      {halo && <StrokePath stroke={stroke} halo />}
      <StrokePath stroke={stroke} />
    </Svg>
  );
}

export function DrawCanvas({ size, strokes, color, width, halo, onLive, onStroke, onErase }: DrawCanvasProps) {
  /** 지금 긋는 획의 점들 — 빠르게 그으면 상태가 한 박자 늦어 따로 둔다 */
  const points = useRef<number[]>([]);
  const [live, setLive] = useState<Stroke | null>(null);
  /** 남은 획(지우개가 읽는다) · 이번 문지르기에서 이미 지웠는지 */
  const latest = useRef(strokes);
  latest.current = strokes;
  const erased = useRef(false);

  const gesture = useMemo(() => {
    /** 화면 좌표 → 0~1000. 종이 밖으로 나가면 가장자리에 붙인다 */
    const unit = (v: number) => Math.max(0, Math.min(DRAW_SIZE, (v / size) * DRAW_SIZE));
    /** 손가락이 닿거나 움직인 자리 하나 */
    const touch = (x: number, y: number) => {
      if (color != null) {
        points.current.push(x, y);
        const stroke = { c: color, w: width, p: [...points.current] };
        setLive(stroke);
        onLive(stroke);
        return;
      }
      const left = eraseAt(latest.current, x, y, ERASER_RADIUS);
      if (left === latest.current) return;
      latest.current = left;
      onErase(left, !erased.current);
      erased.current = true;
    };
    return Gesture.Pan()
      .minDistance(0)          // 톡 찍어도 점이 남는다
      .maxPointers(1)
      .runOnJS(true)
      .onBegin((e) => {
        points.current = [];
        erased.current = false;
        touch(unit(e.x), unit(e.y));
      })
      .onUpdate((e) => touch(unit(e.x), unit(e.y)))
      .onFinalize(() => {
        if (color != null && points.current.length > 0) {
          onStroke({ c: color, w: width, p: simplifyPoints(points.current) });
        }
        points.current = [];
        setLive(null);
      });
  }, [size, color, width, onLive, onStroke, onErase]);

  return (
    <GestureDetector gesture={gesture}>
      <View style={{ width: size, height: size }} testID="couple-draw-canvas">
        <DrawingView strokes={strokes} size={size} halo={halo} />
        {live && <LiveStroke stroke={live} size={size} halo={halo} />}
      </View>
    </GestureDetector>
  );
}
