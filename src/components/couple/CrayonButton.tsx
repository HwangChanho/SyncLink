/**
 * CrayonButton — 2.0 커플 화면의 버튼(크레용 외곽선 알약).
 *
 * 화면 원칙(LEAD 12-20): 한 화면에 주 버튼 하나 → primary 는 화면마다 하나만 쓴다.
 * 누름 느낌: 손을 대면 살짝 작아졌다가 떼면 돌아온다(reanimated 스프링 — duration+dampingRatio 로 적는다,
 *   기본 질량 4 함정 회피: 메모리 reference_motion_pitfalls).
 */
import { type ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { Text } from '@/components/common/AppText';
import { CRAYON } from '@/constants/coupleTheme';
import { CrayonBox } from './CrayonBox';

/** 버튼 종류 — primary(코랄 채움) · soft(버터 채움 — 권하는 다른 길) · secondary(외곽선만) · danger(빨간 외곽선) */
export type CrayonButtonVariant = 'primary' | 'soft' | 'secondary' | 'danger';

export interface CrayonButtonProps {
  label: string;
  onPress: () => void;
  variant?: CrayonButtonVariant;
  disabled?: boolean;
  /** true 면 글자 대신 도는 표시(누를 수 없음) */
  loading?: boolean;
  /** 글자 앞 작은 그림 */
  icon?: ReactNode;
  testID?: string | undefined;
}

/** 종류별 바탕·선·글자 색 */
const LOOK: Record<CrayonButtonVariant, { fill: string; stroke: string; text: string }> = {
  primary:   { fill: CRAYON.coral, stroke: CRAYON.coral, text: CRAYON.onCoral },
  soft:      { fill: CRAYON.butter, stroke: CRAYON.butter, text: CRAYON.ink },
  secondary: { fill: 'transparent', stroke: CRAYON.ink, text: CRAYON.ink },
  danger:    { fill: 'transparent', stroke: CRAYON.danger, text: CRAYON.danger },
};

/** 누름 스프링 — 짧고 덜 튕기게 */
const PRESS_SPRING = { duration: 180, dampingRatio: 0.8 } as const;

export function CrayonButton({
  label, onPress, variant = 'primary', disabled = false, loading = false, icon, testID,
}: CrayonButtonProps) {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  const look = LOOK[variant];
  const inactive = disabled || loading;

  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      onPressIn={() => { scale.value = withSpring(0.96, PRESS_SPRING); }}
      onPressOut={() => { scale.value = withSpring(1, PRESS_SPRING); }}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: inactive, busy: loading }}
      testID={testID}
    >
      {/* 흐린 단추: Android 는 겹친 그림마다 따로 흐려 테두리가 두 겹으로 비친다 → 한 장으로 합쳐 흐린다 */}
      <Animated.View style={[animatedStyle, inactive && styles.dim]} needsOffscreenAlphaCompositing={inactive}>
        <CrayonBox fill={look.fill} stroke={look.stroke} radius={28} seed={label.length + 3} style={styles.box}>
          {loading ? (
            <ActivityIndicator color={look.text} />
          ) : (
            <View style={styles.row}>
              {icon}
              <Text style={[styles.label, { color: look.text }]}>{label}</Text>
            </View>
          )}
        </CrayonBox>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // 높이 56 — 손가락 닿는 면 44 이상(접근성 바닥)을 넉넉히 넘긴다
  box: { height: 56, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { fontSize: 17, fontWeight: '700' },
  dim: { opacity: 0.55 },
});
