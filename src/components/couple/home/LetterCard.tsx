/**
 * LetterCard — 둘의 홈 «편지» 카드. 누르면 편지 화면.
 *   - 열 수 있는 상대 편지가 있으면 버터색 바탕 + 하트로 봉한 편지
 *   - 봉해진 상대 편지가 있으면 잠긴 봉투 + D-N
 *   - 안 연 편지·내가 봉해 둔 편지가 있으면 몇 통인지 한 줄
 *   - 없으면 편지 쓰기를 권한다(혼자면 «연결되면 전해져요»)
 */
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { Envelope, LoveLetter } from '@/components/couple/CoupleArt';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { formatDay } from '@/lib/coupleDays';
import { daysToOpen, homeLetter, letterCounts, letterState, type CoupleLetter } from '@/lib/coupleLetter';

export interface LetterCardProps {
  letters: readonly CoupleLetter[];
  /** 상대 이름 — 아직 없으면 null */
  partnerName: string | null;
  onOpen: () => void;
}

export function LetterCard({ letters, partnerName, onOpen }: LetterCardProps) {
  const { t, i18n } = useTranslation();
  const now = new Date();
  const letter = homeLetter(letters, now);
  const sealed = letter !== null && letterState(letter, now) === 'sealed';
  const title = letter ? t('couple.let_from', { name: partnerName ?? t('couple.q_partner_default') }) : t('couple.let_home');
  let sub = partnerName ? t('couple.let_home_sub') : t('couple.let_solo');
  if (letter) sub = sealed ? t('couple.let_opens', { date: formatDay(letter.openOn, i18n.language) }) : t('couple.let_ready');

  const { received, sent } = letterCounts(letters, now);
  const counts = [
    ...(received > 0 ? [t('couple.let_n_received', { n: received })] : []),
    ...(sent > 0 ? [t('couple.let_n_sent', { n: sent })] : []),
  ].join(' · ');

  return (
    <Pressable onPress={onOpen} style={({ pressed }) => pressed && styles.pressed} accessibilityRole="button" testID="couple-home-letter">
      <CrayonBox seed={27} fill={letter && !sealed ? CRAYON.highlight : CRAYON.card} style={styles.card}>
        {sealed ? <Envelope width={64} locked /> : <LoveLetter width={64} />}
        <View style={styles.body}>
          <Text style={styles.title} numberOfLines={2}>{title}</Text>
          <Text style={[styles.sub, letter && !sealed && styles.subOn]} numberOfLines={2}>{sub}</Text>
          {counts !== '' && <Text style={[styles.sub, letter && !sealed && styles.subOn]} testID="couple-home-letter-counts">{counts}</Text>}
        </View>
        {sealed && <Text style={styles.dday}>{`D-${daysToOpen(letter.openOn, now)}`}</Text>}
      </CrayonBox>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, paddingVertical: 16 },
  body: { flex: 1, gap: 4 },
  title: { fontSize: 17, fontWeight: '700', color: CRAYON.ink },
  sub: { fontSize: 14, color: CRAYON.inkSub },
  // 버터색 바탕에서는 옅은 글이 잘 안 보인다
  subOn: { color: CRAYON.ink },
  dday: { flexShrink: 0, fontFamily: CRAYON_DISPLAY_FONT, fontSize: 24, color: CRAYON.ink },
});
