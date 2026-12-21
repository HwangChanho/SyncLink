/** DrawFab — 오른쪽 아래 연필 단추(그림 그려 보내기). 홈과 낙서장이 같이 쓴다. */
import { Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { CRAYON } from '@/constants/coupleTheme';

/** 내용 기둥 폭·좌우 여백 — 넓은 화면에서 단추가 화면 끝으로 밀려나지 않게 */
const COLUMN_MAX = 480;
const SIDE = 20;

export function DrawFab({ onPress }: { onPress: () => void }) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t('couple.d_first')}
      style={[styles.fab, { right: Math.max(SIDE, (width - COLUMN_MAX) / 2 + SIDE) }]}
      testID="couple-draw-open"
    >
      <Ionicons name="pencil" size={26} color={CRAYON.onCoral} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fab: {
    position: 'absolute', bottom: 18, width: 60, height: 60, borderRadius: 30, backgroundColor: CRAYON.coral,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: CRAYON.ink, shadowOpacity: 0.22, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 4,
  },
});
