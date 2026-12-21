/**
 * AlbumTitle — 사진 탭 머리줄: 제목 + 오른쪽 «사진 | 그림» 전환(LEAD 12-20 «낙서장 = 사진 탭 안 그림 칸», 시안 mock-draw ④).
 */
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';

export type AlbumTab = 'photos' | 'drawings';

export function AlbumTitle({ tab, onChange }: { tab: AlbumTab; onChange: (tab: AlbumTab) => void }) {
  const { t } = useTranslation();
  const item = (value: AlbumTab, label: string) => (
    <Pressable
      onPress={() => onChange(value)}
      hitSlop={4}
      style={[styles.item, tab === value && styles.itemOn]}
      accessibilityRole="tab"
      accessibilityState={{ selected: tab === value }}
      testID={`couple-album-${value}`}
    >
      <Text style={[styles.itemText, tab === value && styles.itemTextOn]}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={styles.row}>
      <Text style={styles.title} accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit>
        {tab === 'photos' ? t('couple.p_title') : t('couple.d_album')}
      </Text>
      <CrayonBox seed={37} radius={20} strokeWidth={1.8} roughness={0.6} style={styles.switch}>
        {item('photos', t('couple.d_tab_photos'))}
        {item('drawings', t('couple.d_tab_drawings'))}
      </CrayonBox>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  title: { flexShrink: 1, fontFamily: CRAYON_DISPLAY_FONT, fontSize: 32, color: CRAYON.ink },
  switch: { flexDirection: 'row', height: 40, padding: 4 },
  item: { minWidth: 48, paddingHorizontal: 10, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  itemOn: { backgroundColor: CRAYON.butter },
  itemText: { fontSize: 14, color: CRAYON.inkSub },
  itemTextOn: { color: CRAYON.ink, fontWeight: '700' },
});
