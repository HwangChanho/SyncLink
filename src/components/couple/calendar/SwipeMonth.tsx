/**
 * SwipeMonth — 달력을 옆으로 밀어 달을 넘긴다(12-30 LEAD).
 *   - 손을 따라 움직이고, 놓을 때 «멈출 자리»(지금 자리 + 속도)가 폭의 40% 를 넘으면 넘긴다
 *   - 넘기면 밀던 쪽으로 나가고 새 달이 반대쪽에서 들어온다. 못 넘기면 제자리로
 *   - 위아래로 움직이면 화면 스크롤에 양보한다
 *   - «동작 줄이기»를 켠 기기는 미끄러짐 없이 바로 바꾼다
 */
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withSpring } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

/** 넘기는 문턱 — 달력 폭의 몇 배 */
const THRESHOLD = 0.4;
/** 놓은 뒤 이만큼(초) 더 미끄러진다고 보고 멈출 자리를 셈한다 */
const GLIDE_SECONDS = 0.2;
const SPRING = { duration: 350, dampingRatio: 1 } as const;

export interface SwipeMonthProps {
  /** 달 넘기기(-1 이전 · 1 다음) */
  onMove: (delta: -1 | 1) => void;
  /** 끌기가 끝난 순간 — 부르는 쪽이 뒤따라 오는 누름을 버리게 */
  onDragEnd: () => void;
  children: ReactNode;
}

export function SwipeMonth({ onMove, onDragEnd, children }: SwipeMonthProps) {
  const reduced = useReducedMotion();
  const x = useSharedValue(0);
  const width = useSharedValue(0);
  /** 넘긴 방향 — 새 달을 그린 뒤 반대쪽에서 들여보낸다 */
  const came = useRef<-1 | 1 | null>(null);
  const [turn, setTurn] = useState(0);

  const move = useCallback((delta: -1 | 1) => {
    came.current = delta;
    onMove(delta);
    setTurn((n) => n + 1);   // 달이 안 바뀌어도(예시 달력) 달력이 제자리로 돌아오게
  }, [onMove]);

  useLayoutEffect(() => {
    if (came.current === null) return;
    x.value = reduced ? 0 : came.current * width.value;
    came.current = null;
    x.value = withSpring(0, SPRING);
  }, [turn, reduced, x, width]);

  const pan = Gesture.Pan()
    .activeOffsetX([-15, 15])
    .failOffsetY([-12, 12])
    .onUpdate((e) => { if (!reduced) x.value = e.translationX; })
    .onEnd((e) => {
      const stop = e.translationX + e.velocityX * GLIDE_SECONDS;
      const delta = stop > 0 ? -1 : 1;
      scheduleOnRN(onDragEnd);
      if (Math.abs(stop) < width.value * THRESHOLD) {
        x.value = withSpring(0, { ...SPRING, velocity: e.velocityX });
      } else if (reduced) {
        scheduleOnRN(move, delta);
      } else {
        x.value = withSpring(-delta * width.value, { duration: 200, dampingRatio: 1, velocity: e.velocityX, overshootClamping: true }, (done) => {
          if (done) scheduleOnRN(move, delta);
        });
      }
    });

  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));

  return (
    <View style={styles.clip} onLayout={(e) => { width.value = e.nativeEvent.layout.width; }}>
      <GestureDetector gesture={pan} touchAction="pan-y">
        <Animated.View style={slide} testID="couple-cal-swipe">{children}</Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({ clip: { overflow: 'hidden' } });
