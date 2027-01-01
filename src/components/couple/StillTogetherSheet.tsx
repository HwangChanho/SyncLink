/**
 * StillTogetherSheet — 30일 넘게 앱을 안 쓰다 돌아온 사람에게 «아직 ○○님과 함께인가요?»를 묻는다(LEAD 2027-01-02).
 * 지웠다 다시 깔아도 같은 계정이면 옛 상대와의 홈이 그대로 열리던 불편 때문이다.
 *
 *   - 네       → 그대로 쓴다
 *   - 아니요   → 그 상대의 «연결 끊기» 화면으로(내보내기·한 번 더 확인은 거기서 한다)
 *   - 바깥 누름 → 이번에는 닫고, 앱을 다시 켜면 또 묻는다
 * 돌아온 뒤에 새로 연결한 상대는 묻지 않는다. 옛 상대가 여럿이면 한 사람씩 묻는다.
 */
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router, usePathname } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { Seat } from '@/components/couple/CoupleArt';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonSheet } from '@/components/couple/CrayonSheet';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { logError } from '@/lib/errorLogger';
import { visitCouple } from '@/services/coupleVisitService';
import { useAppLockStore } from '@/stores/appLockStore';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';

/** 서버에 다시 알리는 간격 — 앱이 앞으로 올 때마다 부르지 않는다 */
const VISIT_EVERY_MS = 6 * 3600 * 1000;

export function StillTogetherSheet() {
  const { t } = useTranslation();
  const pathname = usePathname();
  const me = useAuthStore((s) => s.user);
  const ready = useCoupleStore((s) => s.state === 'ready');
  const couples = useCoupleStore((s) => s.couples);
  const selectCouple = useCoupleStore((s) => s.selectCouple);
  /** «○○님이 맞나요?» 시트가 먼저다 — iOS 는 시트 둘을 한꺼번에 못 띄운다 */
  const asking = useCoupleStore((s) => s.joinRequests.length > 0);

  /** Android 는 시트가 앱 잠금 화면 위에 뜬다 → 잠금을 푼 뒤에 묻는다 */
  const locked = useAppLockStore((s) => s.isLocked);

  const [visitedAt, setVisitedAt] = useState(0);
  /** 마지막으로 앱을 연 때 — 오래 비운 사람만 값이 있다 */
  const [away, setAway] = useState<string | null>(null);
  const [kept, setKept] = useState<readonly string[]>([]);
  const [leaving, setLeaving] = useState<readonly string[]>([]);
  const [closed, setClosed] = useState(false);

  // couples 는 앱이 앞으로 올 때마다 새로 읽힌다 → 그때 간격이 지났으면 다시 알린다
  useEffect(() => {
    if (!ready || Date.now() - visitedAt < VISIT_EVERY_MS) return;
    setVisitedAt(Date.now());
    // 못 부르면(오프라인) 묻지 않고 지나간다
    visitCouple().then(setAway).catch((error: unknown) => logError({ context: 'couple.visit', error }));
  }, [ready, couples, visitedAt]);

  const old = away === null ? [] : couples.filter((c) => c.linkedAt !== undefined && Date.parse(c.linkedAt) < Date.parse(away));
  const target = old.find((c) => !kept.includes(c.spaceId) && !leaving.includes(c.spaceId));
  // 모두 답했고 «아니요»라고 한 상대와는 실제로 끊었을 때만 끝난다(끊기 화면에서 그냥 나오면 다음에 또 묻는다)
  const done = ready && away !== null && !old.some((c) => !kept.includes(c.spaceId));

  useEffect(() => {
    if (!done) return;
    setAway(null);
    visitCouple(true).catch((error: unknown) => logError({ context: 'couple.visit_ack', error }));
  }, [done]);

  const name = target?.partner?.nickname || t('couple.q_partner_default');

  /** 아니요 — 그 상대를 고르고 끊기 화면을 연다 */
  const leave = async () => {
    if (!target) return;
    setLeaving((ids) => [...ids, target.spaceId]);
    await selectCouple(target.spaceId);
    router.push('/couple/end');
  };

  return (
    <CrayonSheet
      // 끊기 화면이 위에 떠 있는 동안 다음 상대를 묻지 않는다
      visible={target !== undefined && !closed && !asking && !locked && !pathname.startsWith('/couple')}
      onClose={() => setClosed(true)}
      testID="couple-still"
    >
      <View style={styles.seats}>
        <Seat label={me?.nickname || t('couple.me')} />
        <Seat label={name} color={CRAYON.sky} />
      </View>
      <Text style={styles.title} accessibilityRole="header">{t('couple.st_title', { name })}</Text>
      <CrayonButton label={t('couple.st_yes')} onPress={() => { if (target) setKept((ids) => [...ids, target.spaceId]); }} testID="couple-still-yes" />
      <CrayonButton label={t('couple.st_no')} variant="soft" onPress={() => { void leave(); }} testID="couple-still-no" />
    </CrayonSheet>
  );
}

const styles = StyleSheet.create({
  seats: { flexDirection: 'row', justifyContent: 'center', gap: 18 },
  title: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 26, lineHeight: 34, color: CRAYON.ink, textAlign: 'center' },
});
