/**
 * 연결 끊기(2.0 · 시안 docs/design/couple-2.0/mock-simple2.png ③, 크레용 다이어리).
 *
 * 한 화면 = 제목 → 보관 상자 그림(«90일») → 그림 칸 4개 → «먼저 내보내기» → «끊기».
 *   - 그림 칸(LEAD 12-21 결정): 사진·답 90일 보관 · 내 일정은 그대로 · 다시 연결하면 복구 · 상대에게 알림
 *   - 끊기는 한 번 더 묻는다 — 누르는 순간 상대에게 알림이 가서 혼자 되돌릴 수 없다.
 *   - 끊은 뒤에는 탭으로 돌아가고, 이동 규칙(useCoupleGate)이 지난 기록 화면을 보여 준다.
 * 여는 곳: 마이의 «연결 관리». 연결된 상대가 없으면 열리지 않는다(탭으로 돌려보낸다).
 */
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { GoHome } from '@/components/common/GoHome';
import { Text } from '@/components/common/AppText';
import { KeepBox } from '@/components/couple/CoupleArt';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonPerk, CrayonPerks, PERK_FILL } from '@/components/couple/CrayonPerk';
import { CrayonScreen } from '@/components/couple/CrayonScreen';
import { CRAYON } from '@/constants/coupleTheme';
import { useCoupleExport } from '@/hooks/useCoupleExport';
import { COUPLE_KEEP_DAYS } from '@/lib/coupleArchive';
import { logError } from '@/lib/errorLogger';
import { showAlert } from '@/lib/webAlert';
import { endCouple } from '@/services/coupleEndService';
import { syncReminderSchedule } from '@/services/reminderService';
import { useCoupleStore } from '@/stores/coupleStore';

export default function CoupleEndScreen() {
  const couple = useCoupleStore((s) => s.couple);
  if (!couple?.partner) return <GoHome />;
  return <EndView spaceId={couple.spaceId} partnerName={couple.partner.nickname} />;
}

function EndView({ spaceId, partnerName }: { spaceId: string; partnerName: string }) {
  const { t } = useTranslation();
  const refresh = useCoupleStore((s) => s.refresh);
  const { run, progress, notice } = useCoupleExport(spaceId);
  const [ending, setEnding] = useState(false);
  const [failed, setFailed] = useState(false);
  const name = partnerName || t('couple.q_partner_default');

  /** 끊기 — 성공하면 이 화면을 닫고 커플을 다시 읽는다 */
  const end = useCallback(async () => {
    setEnding(true);
    setFailed(false);
    try {
      await endCouple(spaceId);
    } catch (error) {
      // 상대가 먼저 끊었을 수도 있다 — 다시 읽어 끊겼으면 화면이 스스로 닫힌다
      logError({ context: 'couple.end', error });
      setFailed(true);
      setEnding(false);
      void refresh();
      return;
    }
    router.dismissTo('/(tabs)');
    await refresh();
    // 상대가 넣은 일정의 기기 알림을 뺀다(내 것은 남는다)
    syncReminderSchedule().catch((error: unknown) => logError({ context: 'reminder.sync', error }));
  }, [spaceId, refresh]);

  const confirm = useCallback(() => {
    showAlert(t('couple.end_confirm', { name }), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('couple.end_cta'), style: 'destructive', onPress: () => { void end(); } },
    ]);
  }, [end, name, t]);

  return (
    <CrayonScreen title={t('couple.end_title')} testID="couple-end">
      {/* 상대가 여럿일 수 있어 누구와 끊는지 먼저 보인다 */}
      <Text style={styles.name} numberOfLines={1} testID="couple-end-name">{name}</Text>
      <View style={styles.box}><KeepBox label={t('couple.end_days', { n: COUPLE_KEEP_DAYS })} /></View>
      <CrayonPerks>
        <CrayonPerk seed={61} fill={PERK_FILL.butter} label={t('couple.end_perk_keep')} icon="images-outline" />
        <CrayonPerk seed={67} fill={PERK_FILL.sky} label={t('couple.end_perk_mine')} icon="calendar-outline" />
        <CrayonPerk seed={71} fill={PERK_FILL.butter} label={t('couple.end_perk_back')} icon="arrow-undo-outline" />
        <CrayonPerk seed={73} fill={PERK_FILL.pink} label={t('couple.end_perk_notify')} icon="notifications-outline" />
      </CrayonPerks>
      <CrayonButton
        label={progress ?? t('couple.end_export_first')}
        variant="soft"
        disabled={progress !== null || ending}
        onPress={() => { void run(); }}
        testID="couple-end-export"
      />
      <CrayonButton
        label={t('couple.end_cta')}
        variant="danger"
        loading={ending}
        disabled={progress !== null}
        onPress={confirm}
        testID="couple-end-confirm"
      />
      {(notice ?? (failed ? t('couple.err_unknown') : null)) && (
        <Text style={styles.notice}>{notice ?? t('couple.err_unknown')}</Text>
      )}
    </CrayonScreen>
  );
}

const styles = StyleSheet.create({
  name: { fontSize: 17, fontWeight: '700', color: CRAYON.ink, textAlign: 'center' },
  box: { alignItems: 'center', paddingTop: 8, paddingBottom: 8 },
  notice: { fontSize: 13, color: CRAYON.danger, textAlign: 'center' },
});
