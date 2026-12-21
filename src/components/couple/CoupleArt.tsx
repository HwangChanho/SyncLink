/**
 * CoupleArt — 2.0 커플 화면의 작은 그림 부품(글 대신 그림 — LEAD 12-20 화면 원칙).
 *   - HeartMark : 코랄 하트
 *   - Seat      : 사람 자리 동그라미(실선 = 들어옴 · 점선 = 아직 비어 있음)
 *   - Envelope  : 오늘의 질문 봉투(숫자 배지 · 자물쇠 선택)
 *   - LoveLetter: 하트로 봉한 편지(앱 아이콘과 같은 그림) — 로그인·시작·잠금·안내 화면
 *   - KeepBox   : 뚜껑 덮인 보관 상자(글자 하나) — 연결 끊기 화면
 * 얼굴·캐릭터는 그리지 않는다(LEAD 기각 이력 — 메모리 project_cute_diary_mascot).
 */
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { Text } from '@/components/common/AppText';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';

/** 코랄 하트 */
export function HeartMark({ size = 18, color = CRAYON.coral }: { size?: number; color?: string }) {
  // 꾸밈 그림 — 화면 읽기에서 숨긴다(속성은 View 에: SVG 에 주면 웹에서 DOM 속성으로 새어 경고가 난다)
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={size} height={size * (22 / 24)} viewBox="0 0 24 22">
        <Path d="M12 20S3 14 3 8a4.5 4.5 0 0 1 9-1 4.5 4.5 0 0 1 9 1c0 6-9 12-9 12z" fill={color} />
      </Svg>
    </View>
  );
}

export interface SeatProps {
  /** 동그라미 안 글자(이름·«나»·«?») */
  label: string;
  /** 채움색(실선 자리) */
  color?: string;
  /** true = 비어 있는 자리(코랄 점선) */
  empty?: boolean;
  /** true = 떠난 사람의 자리(회색 점선) — empty 와 함께 쓴다 */
  gone?: boolean;
  size?: number;
}

/** 사람 자리 — 이름 글자는 크기의 1/5(최소 13) */
export function Seat({ label, color = CRAYON.butter, empty = false, gone = false, size = 96 }: SeatProps) {
  const emptyColor = gone ? CRAYON.inkSub : CRAYON.coral;
  const fontSize = Math.max(13, Math.round(size / 5));
  const stroke = 3;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessibilityLabel={label}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        {empty ? (
          <Circle cx={size / 2} cy={size / 2} r={size / 2 - stroke} stroke={emptyColor} strokeWidth={stroke} strokeDasharray="7 7" fill="none" />
        ) : (
          <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={color} />
        )}
      </Svg>
      {/* 긴 이름은 동그라미 안에서 두 줄까지, 그 뒤는 말줄임(폭 = 지름 - 16) */}
      <Text style={{ fontSize, fontWeight: '700', color: empty ? emptyColor : CRAYON.ink, maxWidth: size - 16, textAlign: 'center' }} numberOfLines={2}>
        {label}
      </Text>
    </View>
  );
}

/** 두 자리 + 가운데 하트 */
export function SeatPair({ left, right, size = 96 }: { left: SeatProps; right: SeatProps; size?: number }) {
  return (
    <View style={pairStyles.row}>
      <Seat {...left} size={size} />
      <HeartMark size={Math.round(size / 5)} />
      <Seat {...right} size={size} />
    </View>
  );
}

const pairStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 14 },
});

export interface EnvelopeProps {
  /** 폭(높이는 폭의 0.69) */
  width?: number;
  /** 0 보다 크면 오른쪽 위 코랄 숫자 배지 */
  badge?: number;
  /** true = 잠긴 봉투(상대가 아직 답하지 않음) */
  locked?: boolean;
}

/** 오늘의 질문 봉투 — 64×44 격자로 그려 width 에 맞춰 늘린다 */
export function Envelope({ width = 64, badge = 0, locked = false }: EnvelopeProps) {
  const height = width * (44 / 64);
  const badgeSize = Math.max(18, Math.round(width * 0.3));
  return (
    <View style={{ width, height }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={height} viewBox="0 0 64 44">
        <Rect x={1} y={1} width={62} height={42} rx={6} fill={CRAYON.envelope} stroke={CRAYON.ink} strokeWidth={2} />
        <Path d="M2 2 H62 L32 26 Z" fill={CRAYON.envelopeFlap} stroke={CRAYON.ink} strokeWidth={2} strokeLinejoin="round" />
        {locked ? (
          <>
            <Circle cx={32} cy={26} r={10} fill={CRAYON.card} />
            <Rect x={26.5} y={24} width={11} height={8} rx={2} fill="none" stroke={CRAYON.ink} strokeWidth={1.8} />
            <Path d="M28.8 24 V21.5 a3.2 3.2 0 0 1 6.4 0 V24" fill="none" stroke={CRAYON.ink} strokeWidth={1.8} />
          </>
        ) : (
          <Circle cx={32} cy={25} r={8} fill={CRAYON.coral} />
        )}
      </Svg>
      {badge > 0 && (
        <View style={[envStyles.badge, { width: badgeSize, height: badgeSize, borderRadius: badgeSize / 2, right: -badgeSize / 3, top: -badgeSize / 3 }]}>
          <Text style={[envStyles.badgeText, { fontSize: Math.round(badgeSize * 0.55) }]}>{badge > 9 ? '9+' : String(badge)}</Text>
        </View>
      )}
    </View>
  );
}

/** 하트로 봉한 편지 — 봉투의 봉인 동그라미(64×44 격자의 32,25) 위에 하트를 얹는다 */
export function LoveLetter({ width = 128 }: { width?: number }) {
  const heart = width * (10 / 64);
  return (
    <View style={{ width, height: width * (44 / 64) }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Envelope width={width} />
      <View style={{ position: 'absolute', left: width / 2 - heart / 2, top: width * (25 / 64) - heart * (11 / 24) }}>
        <HeartMark size={heart} color={CRAYON.card} />
      </View>
    </View>
  );
}

/** 보관 상자 — 뚜껑·몸통 두 네모, 몸통에 글자 하나(«90일»). 96×80 격자 */
export function KeepBox({ label, width = 132 }: { label: string; width?: number }) {
  const height = width * (80 / 96);
  return (
    <View style={{ width, height }} accessibilityLabel={label}>
      <Svg width={width} height={height} viewBox="0 0 96 80">
        <Rect x={9} y={22} width={78} height={56} rx={4} fill={CRAYON.envelope} stroke={CRAYON.ink} strokeWidth={2.4} />
        <Rect x={2} y={2} width={92} height={22} rx={4} fill={CRAYON.envelopeFlap} stroke={CRAYON.ink} strokeWidth={2.4} />
      </Svg>
      <Text style={[envStyles.keep, { fontSize: width * 0.21, top: height * 0.4, lineHeight: height * 0.46 }]}>{label}</Text>
    </View>
  );
}

const envStyles = StyleSheet.create({
  keep: { position: 'absolute', left: 0, right: 0, textAlign: 'center', fontFamily: CRAYON_DISPLAY_FONT, color: CRAYON.ink },
  badge: { position: 'absolute', backgroundColor: CRAYON.coral, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: CRAYON.onCoral, fontWeight: '700' },
});
