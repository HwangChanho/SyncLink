/**
 * PhotosDemo — 둘러보기(로그인 안 함) 사람에게 보이는 «예시» 우리 사진(LEAD 12-21 «예시 커플 화면»).
 *
 * 실제 사진 탭과 같은 짜임(제목 · 달 · 3열 격자 · 같은 날 첫 장에 «12/14»)에 색 면 여섯 칸을 넣는다(사진 파일은 없다).
 * 아래 «로그인하고 올리기»를 누르면 로그인 안내 시트(퍼널 login_prompt:couple_photos).
 */
import { useMemo } from 'react';
import { ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { demoPhotoDates } from '@/lib/coupleDemo';
import { firstOfDayIndexes, groupByMonth } from '@/lib/couplePhotoDates';
import { useLoginPromptStore } from '@/stores/loginPromptStore';

/** 기둥 폭·여백·칸 사이(실제 사진 탭과 같다) */
const COLUMN_MAX = 480;
const SIDE = 20;
const GAP = 6;
/** 칸 색 — 크레용 세 색과 봉투색을 돌려 쓴다 */
const TILE_COLORS = [CRAYON.coral, CRAYON.sky, CRAYON.butter, CRAYON.envelopeFlap, CRAYON.sky, CRAYON.coral];

export function PhotosDemo() {
  const { t, i18n } = useTranslation();
  const openPrompt = useLoginPromptStore((s) => s.open);
  const { width } = useWindowDimensions();
  const cell = Math.floor((Math.min(width, COLUMN_MAX) - SIDE * 2 - GAP * 2) / 3);

  // 견본 여섯 칸 — 달별로 묶는다(오늘 기준 날짜라 달이 둘로 나뉠 수 있다)
  const months = useMemo(() => {
    const items = demoPhotoDates(new Date(), 6).map((takenOn, i) => ({ takenOn, color: TILE_COLORS[i] ?? CRAYON.sky }));
    const thisYear = new Date().getFullYear();
    return groupByMonth(items).map((g) => ({
      ...g,
      title: new Intl.DateTimeFormat(i18n.language, g.year === thisYear ? { month: 'long' } : { year: 'numeric', month: 'long' })
        .format(new Date(g.year, g.month - 1, 1)),
      firsts: firstOfDayIndexes(g.items),
    }));
  }, [i18n.language]);

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.column} showsVerticalScrollIndicator={false} testID="couple-photos-demo">
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">{t('couple.p_title')}</Text>
          <View style={styles.badge}><Text style={styles.badgeText}>{t('auth.guest.demo_badge')}</Text></View>
        </View>
        {months.map((m) => (
          <View key={m.key}>
            <Text style={styles.month}>{m.title}</Text>
            <View style={styles.grid}>
              {m.items.map((item, i) => (
                <View key={`${m.key}-${i}`} style={[styles.tile, { width: cell, height: cell, backgroundColor: item.color }]}>
                  {m.firsts.has(i) && (
                    <Text style={styles.tileDate}>{`${Number(item.takenOn.slice(5, 7))}/${Number(item.takenOn.slice(8, 10))}`}</Text>
                  )}
                </View>
              ))}
            </View>
          </View>
        ))}
        <View style={styles.cta}>
          <CrayonButton
            label={t('couple.demo_photos_cta')}
            onPress={() => openPrompt('couple_photos', t('couple.demo_prompt'))}
            testID="couple-photos-demo-cta"
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CRAYON.paper },
  column: { width: '100%', maxWidth: COLUMN_MAX, alignSelf: 'center', paddingHorizontal: SIDE, paddingBottom: 32 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 12, paddingBottom: 4 },
  title: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 32, color: CRAYON.ink },
  badge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12, backgroundColor: CRAYON.highlight },
  badgeText: { fontSize: 12, fontWeight: '700', color: CRAYON.ink },
  month: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 24, color: CRAYON.ink, marginTop: 18, marginBottom: 8 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GAP },
  tile: { borderRadius: 10, opacity: 0.7 },
  tileDate: {
    position: 'absolute', left: 8, bottom: 6, fontFamily: CRAYON_DISPLAY_FONT, fontSize: 15, color: '#FFFFFF',
    textShadowColor: 'rgba(0,0,0,0.35)', textShadowRadius: 3, textShadowOffset: { width: 0, height: 1 },
  },
  cta: { width: '75%', alignSelf: 'center', marginTop: 24 },
});
