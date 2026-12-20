/**
 * PhotoPair — 둘의 홈 맨 아래 폴라로이드 두 장(시안 mock-crayon «12/14 첫눈 · 한강 산책»).
 *
 * 최근 사진 두 장(찍은 날 손글씨 «12/14»). 사진이 없으면 빈 폴라로이드 두 장 + «사진 올리기» 한 줄.
 * 누르면 onOpen(실제 = 사진 탭). 기울기·테이프는 고정 값(다시 그려도 모양이 같게).
 */
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { Polaroid } from '@/components/couple/Polaroid';
import { CRAYON } from '@/constants/coupleTheme';
import type { CouplePhoto } from '@/services/couplePhotoService';

/** 홈 기둥 폭·좌우 여백(CoupleHome 과 같은 값) */
const COLUMN_MAX = 480;
const SIDE = 20;
/** 두 장 사이 · 폴라로이드 흰 테두리(좌우 합) */
const GAP = 18;
const FRAME = 16;

/** 'YYYY-MM-DD' → '12/14' */
function shortDate(value: string): string {
  return `${Number(value.slice(5, 7))}/${Number(value.slice(8, 10))}`;
}

/**
 * @param photos - 최근 사진(null = 아직 읽는 중 → «사진 올리기» 안내를 숨긴다)
 * @param onOpen - 눌렀을 때(실제 = 사진 탭 · 예시 = 로그인 안내)
 */
export function PhotoPair({ photos, onOpen }: { photos: CouplePhoto[] | null; onOpen: () => void }) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  // 사진 면 한 변 — 렌더 때마다 창 폭으로 잰다
  const size = Math.floor((Math.min(width, COLUMN_MAX) - SIDE * 2 - GAP) / 2) - FRAME;
  const [first, second] = photos ?? [];

  return (
    <Pressable onPress={onOpen} accessibilityRole="button" accessibilityLabel={t('couple.p_title')} testID="couple-home-photos">
      <View style={styles.row}>
        <Polaroid
          uri={first?.url} cacheKey={first?.storagePath} size={size} tilt={-3} tape
          caption={first ? shortDate(first.takenOn) : ' '}
        />
        <Polaroid
          uri={second?.url} cacheKey={second?.storagePath} size={size} tilt={2.5}
          caption={second ? shortDate(second.takenOn) : ' '}
          emptyColors={[CRAYON.sky, CRAYON.butter]}
        />
      </View>
      {photos?.length === 0 && <Text style={styles.hint}>{t('couple.p_add')}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center', gap: GAP, paddingTop: 8 },
  hint: { fontSize: 14, color: CRAYON.inkSub, textAlign: 'center', marginTop: 10 },
});
