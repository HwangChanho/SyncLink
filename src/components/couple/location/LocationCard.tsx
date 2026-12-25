/**
 * LocationCard — 둘의 홈 «지금 우리»(시안 mock-loc ③).
 *   - 누군가 켰으면: 작은 지도(움직이지 않는 그림) + «우리 사이 3.2km · 3분 전»
 *   - 아무도 안 켰으면: «서로 어디쯤인지 보기» 한 줄
 *   - 읽는 중: 지난번 모양대로 자리만 잡는다(늦게 끼어들면 아래 카드가 밀려 엉뚱한 곳이 눌린다)
 * 누르면 위치 화면(예시 홈은 로그인 안내).
 */
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CRAYON } from '@/constants/coupleTheme';
import { agoText, type SharedPoint } from '@/lib/coupleLocation';
import { nextTermsStarted } from '@/lib/locationTerms';
import { useLocationTitle } from '@/hooks/useLocationTitle';
import type { SharedLocation } from '@/services/coupleLocationService';
import { CoupleMap } from './CoupleMap';
import { LiveMap } from './LiveMap';

export interface LocationCardProps {
  mine: SharedLocation;
  partner: SharedLocation;
  now: number;
  /** 아직 읽는 중이고 지난번엔 켜져 있었다 — 빈 지도로 자리를 잡는다 */
  waiting?: boolean | undefined;
  myName: string;
  partnerName: string;
  onOpen: () => void;
}

export function LocationCard({ mine, partner, now, waiting, myName, partnerName, onOpen }: LocationCardProps) {
  const { t } = useTranslation();
  const title = useLocationTitle(mine, partner, partnerName);
  const at: SharedPoint | null = partner?.point ?? null;
  const ago = at && agoText(at.at, now);

  if (!mine && !partner && !waiting) {
    return (
      <Pressable onPress={onOpen} accessibilityRole="button" testID="couple-home-location">
        <CrayonBox seed={29} style={styles.row}>
          <Ionicons name="location-outline" size={22} color={CRAYON.coral} />
          <Text style={styles.open} numberOfLines={1}>{t('couple.loc_open')}</Text>
          <Ionicons name="chevron-forward" size={18} color={CRAYON.inkSub} />
        </CrayonBox>
      </Pressable>
    );
  }
  return (
    <Pressable onPress={onOpen} accessibilityRole="button" testID="couple-home-location">
      <CrayonBox seed={29} style={styles.card}>
        <View style={styles.map}>
          {nextTermsStarted() && (mine?.point || at)
            ? <LiveMap me={mine?.point ?? null} partner={at} myName={myName} partnerName={partnerName} pin={44} interactive={false} />
            : <CoupleMap me={mine?.point ?? null} partner={at} myName={myName} partnerName={partnerName} pin={48} />}
        </View>
        <View style={styles.caption}>
          <Text style={styles.title} numberOfLines={1}>{waiting ? ' ' : title}</Text>
          {ago && <Text style={styles.ago}>{t(`couple.${ago.key}`, { n: ago.n })}</Text>}
          <Ionicons name="chevron-forward" size={18} color={CRAYON.inkSub} />
        </View>
      </CrayonBox>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, paddingVertical: 16 },
  open: { flex: 1, fontSize: 16, color: CRAYON.ink },
  // 크레용 외곽선(굵기 2.4) 안쪽으로 지도를 넣는다
  card: { padding: 4 },
  map: { height: 132, borderTopLeftRadius: 18, borderTopRightRadius: 18, overflow: 'hidden' },
  caption: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 12 },
  title: { flex: 1, fontSize: 16, color: CRAYON.ink },
  ago: { fontSize: 13, color: CRAYON.inkSub },
});
