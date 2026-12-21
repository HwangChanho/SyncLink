/**
 * CrayonBox — 크레용으로 그은 듯한 외곽선을 가진 상자(2.0 커플 화면 공용).
 *
 * 웹 시안은 SVG 필터(feTurbulence)로 선을 흔들었지만 RN 에는 필터가 없다 →
 * roughjs(MIT) 생성기로 둥근 사각형 경로를 «손으로 그은 선»으로 바꿔 react-native-svg 로 그린다.
 *   - seed 를 고정해 다시 그려도 모양이 같다(깜박임 없음).
 *   - 크기를 onLayout 으로 재고, 크기가 바뀔 때만 경로를 다시 만든다.
 *   - 바탕색은 View 의 backgroundColor + borderRadius, 외곽선만 SVG — 선이 바탕 밖으로 살짝 삐져나와 크레용 느낌이 난다.
 */
import { memo, useMemo, useState, type ReactNode } from 'react';
import { StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import rough from 'roughjs';
import { CRAYON } from '@/constants/coupleTheme';

/** 경로 생성기는 하나만 둔다(상태 없음) */
const generator = rough.generator();

/**
 * 둥근 사각형 SVG 경로.
 * @param w - 폭 · @param h - 높이 · @param r - 모서리 반지름 · @param inset - 선 두께 절반만큼 안쪽으로
 * @returns SVG path d
 */
function roundedRectPath(w: number, h: number, r: number, inset: number): string {
  const x0 = inset, y0 = inset, x1 = w - inset, y1 = h - inset;
  const rr = Math.max(0, Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2));
  // 모서리는 진짜 호(A) — 바탕의 borderRadius 와 겹쳐야 한다(2차 곡선이면 동그라미·알약에서 네모지게 어긋난다)
  const corner = (x: number, y: number) => `A${rr} ${rr} 0 0 1 ${x} ${y}`;
  return `M${x0 + rr} ${y0} H${x1 - rr} ${corner(x1, y0 + rr)} V${y1 - rr} ${corner(x1 - rr, y1)}`
    + ` H${x0 + rr} ${corner(x0, y1 - rr)} V${y0 + rr} ${corner(x0 + rr, y0)} Z`;
}

export interface CrayonBoxProps {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** 바탕색. 기본 = 카드색 */
  fill?: string;
  /** 외곽선 색. null 이면 외곽선 없음 */
  stroke?: string | null;
  /** 외곽선 두께(기본 2.4 — 시안 값) */
  strokeWidth?: number;
  /** 모서리 반지름(기본 22) */
  radius?: number;
  /** 흔들림 정도(기본 1.1 — 0 이면 반듯한 선) */
  roughness?: number;
  /** 모양 고정용 씨앗 — 상자마다 다르게 주면 서로 다른 손맛이 난다 */
  seed?: number;
  testID?: string;
}

function CrayonBoxImpl({
  children, style, fill = CRAYON.card, stroke = CRAYON.ink, strokeWidth = 2.4,
  radius = 22, roughness = 1.1, seed = 1, testID,
}: CrayonBoxProps) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);

  /** 크기가 실제로 바뀔 때만 상태를 바꾼다(같은 값으로 다시 그리기 방지) */
  const onLayout = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    const w = Math.round(width), h = Math.round(height);
    setSize((prev) => (prev && prev.w === w && prev.h === h ? prev : { w, h }));
  };

  // 크기·모양 값이 같으면 경로를 다시 만들지 않는다
  const paths = useMemo(() => {
    if (!size || !stroke || size.w < 4 || size.h < 4) return [];
    const drawable = generator.path(roundedRectPath(size.w, size.h, radius, strokeWidth / 2), {
      seed, roughness, strokeWidth, stroke, bowing: 0.6, disableMultiStroke: false,
    });
    return generator.toPaths(drawable).map((p) => p.d);
  }, [size, radius, strokeWidth, roughness, seed, stroke]);

  return (
    <View style={[{ backgroundColor: fill, borderRadius: radius }, style]} onLayout={onLayout} testID={testID}>
      {size && paths.length > 0 && (
        <Svg width={size.w} height={size.h} style={StyleSheet.absoluteFill} pointerEvents="none">
          {paths.map((d, i) => (
            <Path key={i} d={d} stroke={stroke ?? CRAYON.ink} strokeWidth={strokeWidth} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          ))}
        </Svg>
      )}
      {children}
    </View>
  );
}

export const CrayonBox = memo(CrayonBoxImpl);
