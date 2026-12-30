/** DdayMark — 디데이 그림 하나(색 동그라미 안 벡터 그림). 목록·고르는 칸·홈 카드가 같이 쓴다. 장식이라 화면 읽기는 건너뛴다. */
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { CRAYON } from '@/constants/coupleTheme';
import { DDAY_ICONS, type DdayIcon } from '@/constants/ddayIcons';

export function DdayMark({ icon, size = 34 }: { icon: DdayIcon; size?: number }) {
  return (
    <View
      style={[styles.circle, { width: size, height: size, borderRadius: size / 2, backgroundColor: DDAY_ICONS[icon] }]}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      <Ionicons name={icon} size={Math.round(size * 0.55)} color={CRAYON.ink} />
    </View>
  );
}

const styles = StyleSheet.create({
  circle: { alignItems: 'center', justifyContent: 'center' },
});
