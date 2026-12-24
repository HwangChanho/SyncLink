/**
 * JoinRequestSheet — 내 초대를 누가 수락했을 때 부른 사람에게 묻는 시트: «○○님이 맞나요?» (LEAD 12-23).
 *
 * 링크가 다른 사람에게 넘어갈 수 있어, 여기서 «맞아요»를 눌러야 연결된다. «아니에요»면 서버가 초대 코드를 바꾼다.
 * 탭 화면 어디에 있든 뜬다. 알림이 꺼져 있어도 보이게, 부르는 동안 잠깐마다 다시 읽는다.
 * 바깥을 눌러 닫으면 답하지 않은 것이라 다음에 앱이 앞으로 올 때 다시 묻는다.
 */
import { useEffect, useState } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { logError } from '@/lib/errorLogger';
import { answerJoinRequest } from '@/services/coupleService';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';
import { CrayonButton } from './CrayonButton';
import { CrayonSheet } from './CrayonSheet';
import { SeatPair } from './CoupleArt';

/** 부르는 동안 다시 읽는 간격 */
const POLL_MS = 20_000;

export function JoinRequestSheet() {
  const { t } = useTranslation();
  const calling = useCoupleStore((s) => s.waiting != null);
  const request = useCoupleStore((s) => s.joinRequests[0]);
  const loadJoinRequests = useCoupleStore((s) => s.loadJoinRequests);
  const refresh = useCoupleStore((s) => s.refresh);
  const selectCouple = useCoupleStore((s) => s.selectCouple);
  const myName = useAuthStore((s) => s.user?.nickname) || t('couple.me');
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null);
  const [failed, setFailed] = useState(false);
  /** 답하지 않고 닫은 사람 — 앱이 다시 앞으로 올 때까지 묻지 않는다 */
  const [dismissed, setDismissed] = useState<string | null>(null);

  useEffect(() => {
    if (!calling) return undefined;
    const timer = setInterval(() => { if (AppState.currentState === 'active') void loadJoinRequests(); }, POLL_MS);
    const sub = AppState.addEventListener('change', (next) => { if (next === 'active') setDismissed(null); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [calling, loadJoinRequests]);

  if (!calling || !request) return null;

  /** 답을 보내고 커플을 다시 읽는다(연결됐으면 그 상대로 바꿔 축하 장면, 아니면 다음 사람) */
  const answer = async (ok: boolean) => {
    setBusy(ok ? 'yes' : 'no');
    setFailed(false);
    try {
      const linked = await answerJoinRequest(request.id, ok);
      await refresh();
      const joined = linked && useCoupleStore.getState().couples.find((c) => c.partner?.id === request.id);
      if (joined) await selectCouple(joined.spaceId);
      await loadJoinRequests();
    } catch (error) {
      logError({ context: 'couple.join.answer', error });
      setFailed(true);
    } finally {
      setBusy(null);
    }
  };

  return (
    <CrayonSheet visible={dismissed !== request.id} onClose={() => { if (!busy) setDismissed(request.id); }} testID="couple-join-request">
      <View style={styles.pair}>
        <SeatPair left={{ label: myName, color: CRAYON.butter }} right={{ label: request.nickname, color: CRAYON.sky }} />
      </View>
      <Text style={styles.title} accessibilityRole="header" lineBreakStrategyIOS="hangul-word">{t('couple.join_title', { name: request.nickname })}</Text>
      {failed && <Text style={styles.error}>{t('couple.err_unknown')}</Text>}
      <CrayonButton label={t('couple.join_yes')} loading={busy === 'yes'} disabled={busy !== null} onPress={() => { void answer(true); }} testID="couple-join-yes" />
      <CrayonButton label={t('couple.join_no')} variant="secondary" loading={busy === 'no'} disabled={busy !== null} onPress={() => { void answer(false); }} testID="couple-join-no" />
    </CrayonSheet>
  );
}

const styles = StyleSheet.create({
  pair: { paddingVertical: 8 },
  title: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 30, color: CRAYON.ink, textAlign: 'center' },
  error: { fontSize: 14, color: CRAYON.danger, textAlign: 'center' },
});
