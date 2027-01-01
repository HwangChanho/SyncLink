/**
 * PlayCard — 둘의 홈 «같이 놀기» 카드. 누르면 놀이 목록(couple/play).
 * 서버에서 읽는 값이 없어 늘 같은 모습이다. 크기·글은 바로 아래 편지 카드(LetterCard)와 맞춘다.
 */
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CardsArt } from '@/components/couple/play/PlayArt';
import { CRAYON } from '@/constants/coupleTheme';

export function PlayCard({ onOpen }: { onOpen: () => void }) {
  const { t } = useTranslation();
  return (
    <Pressable onPress={onOpen} style={({ pressed }) => pressed && styles.pressed} accessibilityRole="button" testID="couple-home-play">
      <CrayonBox seed={25} style={styles.card}>
        {/* 편지 그림(폭 64)과 같은 자리를 잡아 두 카드의 글이 한 줄에 선다 */}
        <View style={styles.art}><CardsArt size={52} /></View>
        <View style={styles.body}>
          <Text style={styles.title} numberOfLines={2}>{t('couple.pl_title')}</Text>
          <Text style={styles.sub} numberOfLines={2}>{t('couple.pl_entry_sub')}</Text>
        </View>
      </CrayonBox>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, paddingVertical: 16 },
  art: { width: 64, alignItems: 'center' },
  body: { flex: 1, gap: 4 },
  title: { fontSize: 17, fontWeight: '700', color: CRAYON.ink },
  sub: { fontSize: 14, color: CRAYON.inkSub },
});
