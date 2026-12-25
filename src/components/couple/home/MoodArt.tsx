/**
 * MoodArt — 마음 날씨 그림 여섯 개(해·하트·구름·비·번개·달). 얼굴은 그리지 않는다(LEAD 캐릭터 기각).
 * 48×48 격자에 잉크 외곽선 + 크레용 색. 꾸밈이라 화면 읽기에서는 숨기고, 이름은 부르는 쪽이 붙인다.
 */
import type { ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { CRAYON } from '@/constants/coupleTheme';
import type { Mood } from '@/lib/coupleMood';

/** 외곽선 공통 모양 */
const LINE = { stroke: CRAYON.ink, strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
/** 구름 — 비·번개는 같은 구름을 위로 올려 쓴다 */
const CLOUD = 'M14 34a8 8 0 0 1-.6-16A11 11 0 0 1 34 16.6 8.8 8.8 0 0 1 34.6 34Z';
const CLOUD_HIGH = 'M14 28a8 8 0 0 1-.6-16A11 11 0 0 1 34 10.6 8.8 8.8 0 0 1 34.6 28Z';

const ART: Record<Mood, ReactNode> = {
  sun: (
    <>
      <Path d="M24 4v5M24 39v5M4 24h5M39 24h5M9.9 9.9l3.5 3.5M34.6 34.6l3.5 3.5M38.1 9.9l-3.5 3.5M13.4 34.6l-3.5 3.5" fill="none" {...LINE} strokeWidth={2.6} />
      <Circle cx={24} cy={24} r={10} fill={CRAYON.butter} {...LINE} />
    </>
  ),
  miss: <Path d="M24 41S6 30 6 17.5A9.2 9.2 0 0 1 24 15a9.2 9.2 0 0 1 18 2.5C42 30 24 41 24 41Z" fill={CRAYON.coral} {...LINE} />,
  cloud: <Path d={CLOUD} fill={CRAYON.card} {...LINE} />,
  rain: (
    <>
      <Path d={CLOUD_HIGH} fill={CRAYON.card} {...LINE} />
      <Path d="M16 33l-2.5 7M25 33l-2.5 7M34 33l-2.5 7" fill="none" {...LINE} stroke={CRAYON.sky} strokeWidth={3.4} />
    </>
  ),
  storm: (
    <>
      <Path d={CLOUD_HIGH} fill={CRAYON.divider} {...LINE} />
      <Path d="M26 23l-8 11h6l-3 10 10-13h-6l4-8Z" fill={CRAYON.butter} {...LINE} />
    </>
  ),
  moon: <Path d="M29 7a17.5 17.5 0 1 0 12.4 25.4A15 15 0 0 1 29 7Z" fill={CRAYON.butter} {...LINE} />,
};

export function MoodArt({ mood, size = 36 }: { mood: Mood; size?: number }) {
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size} viewBox="0 0 48 48">{ART[mood]}</Svg>
    </View>
  );
}
