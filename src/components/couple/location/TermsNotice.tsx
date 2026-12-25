/**
 * TermsNotice — 바뀔 위치 약관을 시행 전까지 알리는 한 줄(누르면 약관). 시행일이 되면 저절로 사라진다.
 */
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CRAYON } from '@/constants/coupleTheme';
import { LOCATION_TERMS_URL, nextTermsStarted } from '@/lib/locationTerms';

export function TermsNotice() {
  const { t } = useTranslation();
  if (nextTermsStarted()) return null;
  return (
    <Pressable onPress={() => { void Linking.openURL(LOCATION_TERMS_URL); }} style={({ pressed }) => [styles.row, pressed && styles.pressed]} accessibilityRole="link" testID="couple-location-terms-soon">
      <Ionicons name="map-outline" size={20} color={CRAYON.ink} />
      <View style={styles.texts}>
        <Text style={styles.title}>{t('couple.loc_terms_soon')}</Text>
        <Text style={styles.sub}>{t('couple.loc_terms_soon_sub')}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={CRAYON.inkSub} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 16, backgroundColor: CRAYON.highlight },
  pressed: { opacity: 0.7 },
  texts: { flex: 1, gap: 2 },
  title: { fontSize: 14, color: CRAYON.ink },
  sub: { fontSize: 13, color: '#665C54' },
});
