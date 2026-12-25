/**
 * MapButtons — 지도 오른쪽의 확대 · 축소 · 한눈에 보기.
 * 두 손가락을 못 쓰는 때에도(한 손·화면 읽기) 지도를 움직일 수 있게 한다.
 */
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { CRAYON } from '@/constants/coupleTheme';
import { PANEL_OVERLAP } from './mapLayout';

export interface MapButtonsProps {
  /** 확대(+1)·축소(-1) */
  onZoom: (step: 1 | -1) => void;
  /** 두 사람이 다 보이게 */
  onFit: () => void;
}

export function MapButtons({ onZoom, onFit }: MapButtonsProps) {
  const { t } = useTranslation();
  return (
    <View style={styles.column} pointerEvents="box-none">
      <MapButton icon="add" label={t('couple.loc_zoom_in')} onPress={() => onZoom(1)} testID="couple-map-in" />
      <MapButton icon="remove" label={t('couple.loc_zoom_out')} onPress={() => onZoom(-1)} testID="couple-map-out" />
      <MapButton icon="people" label={t('couple.loc_fit')} onPress={onFit} testID="couple-map-fit" />
    </View>
  );
}

function MapButton({ icon, label, onPress, testID }: { icon: 'add' | 'remove' | 'people'; label: string; onPress: () => void; testID: string }) {
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.button, pressed && styles.pressed]} accessibilityRole="button" accessibilityLabel={label} testID={testID}>
      <Ionicons name={icon} size={22} color={CRAYON.ink} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  column: { position: 'absolute', right: 12, bottom: PANEL_OVERLAP + 16, gap: 8 },
  button: { width: 48, height: 48, borderRadius: 24, backgroundColor: CRAYON.card, borderWidth: 1.5, borderColor: CRAYON.ink, alignItems: 'center', justifyContent: 'center' },
  pressed: { backgroundColor: CRAYON.butter },
});
