/**
 * DashedLine — 목록 줄 사이 점선. 줄(부모) 안에 넣으면 위나 아래 가장자리에 붙는다(자리를 차지하지 않는다).
 *
 * 🔴 `borderBottomWidth` + `borderStyle: 'dashed'` 로 긋지 말 것 — iOS 는 한쪽 변만 점선인 테두리를 그리지 않는다
 *    (웹에서는 보여서 놓친다 · 12-21 시뮬에서 확인). 네 변을 모두 점선으로 두른 상자를 한 줄 높이로 잘라 쓴다.
 */
import { StyleSheet, View } from 'react-native';
import { CRAYON } from '@/constants/coupleTheme';

/** @param edge - 붙을 가장자리(기본 아래) */
export function DashedLine({ edge = 'bottom' }: { edge?: 'top' | 'bottom' }) {
  return (
    <View style={[styles.clip, edge === 'top' ? styles.top : styles.bottom]}>
      <View style={styles.dash} />
    </View>
  );
}

const styles = StyleSheet.create({
  clip: { position: 'absolute', left: 0, right: 0, height: 1, overflow: 'hidden', pointerEvents: 'none' },
  top: { top: 0 },
  bottom: { bottom: 0 },
  dash: { height: 4, borderWidth: 1, borderStyle: 'dashed', borderColor: CRAYON.divider },
});
