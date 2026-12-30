/**
 * 지난 기록(2.0 · 시안 docs/design/couple-2.0/mock-my.png ④, 크레용 다이어리) — 끊긴 뒤 90일 동안의 화면.
 *
 * 두 가지로 열린다
 *   1. 연결이 끊긴 채 앱을 엶 → 이동 규칙(useCoupleGate)이 여기로 보낸다: «새로 연결하기» · «나중에»(혼자 쓰기)
 *   2. 새 사람과 연결한 뒤 마이의 «지난 기록» → 뒤로 가기만 있다
 * 볼 수 있는 것은 장수·답 수와 내보내기뿐이다(LEAD 12-20 «그동안 내보내기만»).
 * 여러 번 끊었으면 최근 것부터 이어서 보인다.
 */
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { GoHome } from '@/components/common/GoHome';
import { Text } from '@/components/common/AppText';
import { Envelope, Seat } from '@/components/couple/CoupleArt';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonScreen } from '@/components/couple/CrayonScreen';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { useCoupleExport } from '@/hooks/useCoupleExport';
import { keepUntil } from '@/lib/coupleArchive';
import type { EndedCouple } from '@/services/coupleEndService';
import * as coupleService from '@/services/coupleService';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';
import { withWait } from '@/stores/waitStore';

export default function CoupleEndedScreen() {
  const { t } = useTranslation();
  const couple = useCoupleStore((s) => s.couple);
  const ended = useCoupleStore((s) => s.ended);
  if (ended.length === 0) return <GoHome />;
  if (!couple) return <AloneView ended={ended} />;
  return (
    <CrayonScreen title={t('couple.my_past')} testID="couple-ended">
      {ended.map((e) => <Record key={e.spaceId} record={e} />)}
    </CrayonScreen>
  );
}

/** 연결이 없을 때 — 지난 기록 + 새로 연결하기 */
function AloneView({ ended }: { ended: EndedCouple[] }) {
  const { t } = useTranslation();
  const setCouple = useCoupleStore((s) => s.setCouple);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  /** 나중에 — 혼자 쓰는 공간만 만들고 홈으로(내 일정은 그대로 있다) */
  const later = useCallback(() => withWait(async () => {
    setBusy(true);
    setFailed(false);
    try {
      setCouple(await coupleService.startCouple({ name: t('couple.space_default_name'), startedOn: null }));
      router.dismissTo('/(tabs)');
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }), [setCouple, t]);

  return (
    <SafeAreaView style={styles.screen} testID="couple-ended">
      <ScrollView contentContainerStyle={styles.column} showsVerticalScrollIndicator={false}>
        <Pressable onPress={() => { void later(); }} disabled={busy} hitSlop={12} style={styles.later} accessibilityRole="button" testID="couple-ended-later">
          <Text style={styles.sub}>{t('couple.later')}</Text>
        </Pressable>
        {ended.map((e) => <Record key={e.spaceId} record={e} showWho />)}
        <CrayonButton
          label={t('couple.ended_new')}
          variant="secondary"
          disabled={busy}
          onPress={() => router.replace('/couple/start')}
          testID="couple-ended-new"
        />
        {failed && <Text style={styles.notice}>{t('couple.err_unknown')}</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

/**
 * 지난 기록 하나 — 두 자리 · 보관 기한 · 장수 · 내보내기.
 * @param showWho - 누가 끊었는지 제목으로 보일지(새 연결이 있으면 보이지 않는다 — 지난 일이다)
 */
function Record({ record, showWho = false }: { record: EndedCouple; showWho?: boolean }) {
  const { t, i18n } = useTranslation();
  const myName = useAuthStore((s) => s.user?.nickname ?? '');
  const { run, progress, notice } = useCoupleExport(record.spaceId);
  const name = record.partnerName ?? t('couple.q_partner_default');
  const title = record.endedBy === 'me' ? t('couple.ended_by_me')
    : record.endedBy === 'partner' ? t('couple.ended_by_partner', { name })
      : t('couple.ended_left');

  return (
    <View style={styles.record}>
      <View style={styles.seats}>
        <Seat label={myName || t('couple.me')} />
        <View style={styles.dot} />
        <Seat label={record.partnerName ?? '?'} empty gone />
      </View>
      {showWho && <Text style={styles.title} accessibilityRole="header">{title}</Text>}
      <Text style={styles.sub}>{t('couple.ended_until', { date: keepUntil(record.endedAt, i18n.language) })}</Text>
      <CrayonBox seed={83} style={styles.card}>
        <View style={styles.counts}>
          <View style={styles.count}>
            <Ionicons name="images-outline" size={26} color={CRAYON.ink} />
            <Text style={styles.number} accessibilityLabel={t('couple.ended_photos', { n: record.photoCount })}>{record.photoCount}</Text>
          </View>
          <View style={styles.count}>
            <Envelope width={36} />
            <Text style={styles.number} accessibilityLabel={t('couple.ended_answers', { n: record.answerCount })}>{record.answerCount}</Text>
          </View>
        </View>
        {/* 상대가 떠난(탈퇴) 기록은 돌아올 길이 없다 */}
        {record.partnerName != null && <Text style={styles.sub}>{t('couple.ended_restore')}</Text>}
      </CrayonBox>
      <CrayonButton
        label={progress ?? t('couple.export_cta')}
        variant="soft"
        disabled={progress !== null}
        onPress={() => { void run(); }}
        testID="couple-ended-export"
      />
      {notice && <Text style={styles.notice}>{notice}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CRAYON.paper },
  column: { flexGrow: 1, width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 22, paddingBottom: 24, gap: 14 },
  later: { alignSelf: 'flex-end', minHeight: 44, justifyContent: 'center' },
  record: { gap: 14, paddingBottom: 6 },
  seats: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 18, paddingTop: 12 },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: CRAYON.inkSub },
  title: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 32, lineHeight: 40, color: CRAYON.ink, textAlign: 'center' },
  sub: { fontSize: 14, color: CRAYON.inkSub, textAlign: 'center' },
  card: { paddingVertical: 18, paddingHorizontal: 16, gap: 12 },
  counts: { flexDirection: 'row', justifyContent: 'center', gap: 44 },
  count: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  number: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 28, color: CRAYON.ink },
  notice: { fontSize: 13, color: CRAYON.danger, textAlign: 'center' },
});
