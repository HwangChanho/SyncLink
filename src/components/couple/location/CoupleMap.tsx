/**
 * CoupleMap — 크레용 낙서 지도 위 두 사람(시안 mock-loc). 켜기 전 안내의 예시와, 아직 아무 위치도 없을 때 쓴다(진짜 지도 = LiveMap).
 *
 * 길·강·공원은 꾸밈 그림이다(실제 지도가 아니다). 두 핀의 방향만 실제와 같다 — 정확한 곳은 «지도 앱에서 보기»로.
 * 크기는 부모가 정한다(부모를 꽉 채운다). 카드의 둥근 모서리는 부모가 overflow 로 자른다.
 */
import { useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Line, Path, Rect } from 'react-native-svg';
import { Text } from '@/components/common/AppText';
import { CRAYON } from '@/constants/coupleTheme';
import { placePins, type PinSpot, type SharedPoint } from '@/lib/coupleLocation';

/** 지도 바탕·길·강·공원 색(시안) */
const GROUND = '#F2EADC';
const ROAD = '#FFFDF6';
const RIVER = '#BFDCEB';
const PARK = '#D5E5C6';

export interface CoupleMapProps {
  me: SharedPoint | null;
  partner: SharedPoint | null;
  myName: string;
  partnerName: string;
  /** 핀 지름 */
  pin?: number;
}

export function CoupleMap({ me, partner, myName, partnerName, pin = 64 }: CoupleMapProps) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  const spots = size ? placePins(me, partner, size.w, size.h, pin / 2) : null;
  return (
    <View
      style={StyleSheet.absoluteFill}
      onLayout={(e: LayoutChangeEvent) => { const { width: w, height: h } = e.nativeEvent.layout; setSize({ w, h }); }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg width="100%" height="100%" viewBox="0 0 360 520" preserveAspectRatio="xMidYMid slice" style={StyleSheet.absoluteFill}>
        <Rect x={-400} y={-400} width={1160} height={1320} fill={GROUND} />
        <Path d="M46 158 C70 128 138 132 156 168 C174 204 150 246 108 250 C62 254 24 196 46 158 Z" fill={PARK} />
        <Path d="M-400 372 C-200 352 -40 366 62 366 C158 368 210 372 258 340 C300 312 344 308 400 322 C520 350 640 330 760 336" stroke={RIVER} strokeWidth={34} fill="none" strokeLinecap="round" />
        <Path d="M-400 78 C-200 112 -60 128 60 158 C180 188 290 216 420 240 C560 266 660 280 760 300" stroke={ROAD} strokeWidth={13} fill="none" />
        <Path d="M-400 276 C-160 270 20 280 150 276 C270 272 420 280 760 274" stroke={ROAD} strokeWidth={12} fill="none" />
        <Path d="M156 -400 C150 -160 142 40 132 190 C122 320 104 460 88 920" stroke={ROAD} strokeWidth={12} fill="none" />
        <Path d="M184 -400 C188 -120 180 60 184 240 C188 400 180 640 186 920" stroke={ROAD} strokeWidth={11} fill="none" />
        <Path d="M334 -400 C322 -140 316 80 300 240 C286 380 282 620 262 920" stroke={ROAD} strokeWidth={13} fill="none" />
      </Svg>
      {size && spots?.me && spots.partner && (
        <Svg width={size.w} height={size.h} style={StyleSheet.absoluteFill}>
          <Line
            x1={spots.me.x} y1={spots.me.y} x2={spots.partner.x} y2={spots.partner.y}
            stroke={CRAYON.coral} strokeWidth={3.5} strokeDasharray="2 9" strokeLinecap="round"
          />
        </Svg>
      )}
      {spots?.me && <Pin spot={spots.me} name={myName} color={CRAYON.butter} size={pin} />}
      {spots?.partner && <Pin spot={spots.partner} name={partnerName} color={CRAYON.sky} size={pin} />}
    </View>
  );
}

/** 낙서 지도의 정해진 자리에 놓인 핀 */
function Pin({ spot, name, color, size }: { spot: PinSpot; name: string; color: string; size: number }) {
  return (
    <View style={{ position: 'absolute', left: spot.x - size / 2, top: spot.y - size / 2 }}>
      <PinFace name={name} color={color} size={size} />
    </View>
  );
}

/** 이름이 든 동그란 핀 — 띄어 쓴 긴 이름은 두 줄까지 */
export function PinFace({ name, color, size }: { name: string; color: string; size: number }) {
  return (
    <View style={[styles.pin, { width: size, height: size, borderRadius: size / 2, backgroundColor: color }]}>
      <Text style={[styles.name, { fontSize: Math.max(12, Math.round(size / 4.6)) }]} numberOfLines={2}>{name}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pin: { borderWidth: 3, borderColor: CRAYON.ink, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  name: { fontWeight: '700', color: CRAYON.ink, textAlign: 'center' },
});
