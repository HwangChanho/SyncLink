/**
 * AnswerSheet — 상대가 물은 것 하나에 답하는 시트의 틀. 약속(PlanSheet)과 일정 바꾸기(ChangeSheet)가 같이 쓴다.
 *   - 받은 것: «좋아요» · «안 돼요»(누르면 이유 칸 — 비워도 보낼 수 있다)
 *   - 내가 묻고 기다리는 것: «거두기»
 *   - 답이 온 것: 결과와 이유 · «확인»(+ extra)
 */
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { NO_WEB_OUTLINE, Text, TextInput } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonSheet } from '@/components/couple/CrayonSheet';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { REASON_MAX } from '@/lib/datePlan';
import { PlanGoneError } from '@/services/datePlanService';

export interface AnswerSheetProps {
  /** 물은 것 — 약속이든 일정 바꾸기든 이 네 칸은 같다 */
  ask: { mine: boolean; title: string; status: 'pending' | 'accepted' | 'declined'; reason: string | null };
  /** 답을 기다리는 동안의 첫 줄(«○○님이 … 싶어 해요»). 내가 물었거나 답이 왔으면 시트가 알아서 적는다 */
  fromLine: string;
  /** 상대가 안 된다고 했을 때의 첫 줄 */
  noLine: string;
  partnerName: string;
  /** 제목 아래 내용(언제 · 바뀌는 칸) */
  children?: ReactNode;
  /** 그사이 거뒀을 때의 안내 */
  goneText: string;
  /** testID 앞머리 */
  testID: string;
  onAnswer: (ok: boolean, reason?: string) => Promise<unknown>;
  onCancel: () => Promise<unknown>;
  onClear: () => Promise<unknown>;
  onClose: () => void;
  /** 서버에서 바뀌었다 — yes 면 내가 좋다고 해서 일정이 바뀌었다 */
  onChanged: (yes: boolean) => void;
  /** 안 된다는 답에 덧붙일 버튼(다시 묻기). 서버 일을 하는 중이면 못 누르게 busy 를 준다 */
  again?: ((busy: boolean) => ReactNode) | undefined;
}

type Work = 'yes' | 'no' | 'cancel' | 'clear';

export function AnswerSheet({
  ask, fromLine, noLine, partnerName, children, goneText, testID, onAnswer, onCancel, onClear, onClose, onChanged, again,
}: AnswerSheetProps) {
  const { t } = useTranslation();
  /** «안 돼요»를 눌러 이유를 적는 중 */
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState<Work | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  /** 서버 일을 하고, 되면 닫는다. 실패하면 열린 채로 알린다 */
  const run = async (kind: Work, work: () => Promise<unknown>) => {
    if (busy) return;
    setBusy(kind);
    setNotice(null);
    try {
      await work();
      onClose();
      onChanged(kind === 'yes');
    } catch (error) {
      const gone = error instanceof PlanGoneError;
      setNotice(gone ? goneText : t('couple.err_unknown'));
      // 거둔 것이면 뒤의 목록에서도 사라지게
      if (gone) onChanged(false);
      setBusy(null);
    }
  };

  const answered = ask.status !== 'pending';
  let head = fromLine;
  if (ask.mine) head = t('couple.plan_waiting', { name: partnerName });
  if (ask.status === 'accepted') head = t('couple.plan_yes_from', { name: partnerName });
  if (ask.status === 'declined') head = noLine;

  return (
    <CrayonSheet visible onClose={() => { if (!busy) onClose(); }} testID={`${testID}-sheet`}>
      <View style={styles.top}>
        <Text style={styles.head}>{head}</Text>
        <Text style={styles.title} accessibilityRole="header" lineBreakStrategyIOS="hangul-word">{ask.title}</Text>
        {children}
      </View>

      {ask.reason && (
        <CrayonBox seed={37} fill={CRAYON.highlight} style={styles.reason}>
          <Text style={styles.reasonText} testID={`${testID}-reason-text`}>{ask.reason}</Text>
        </CrayonBox>
      )}
      {declining && (
        <TextInput
          value={reason}
          onChangeText={setReason}
          placeholder={t('couple.plan_reason')}
          placeholderTextColor={CRAYON.inkSub}
          accessibilityLabel={t('couple.plan_reason')}
          style={[styles.input, NO_WEB_OUTLINE]}
          autoFocus
          multiline
          maxLength={REASON_MAX}
          testID={`${testID}-reason`}
        />
      )}
      {notice && <Text style={styles.error} testID={`${testID}-notice`}>{notice}</Text>}

      {!ask.mine && !declining && (
        <>
          <CrayonButton label={t('couple.plan_yes')} loading={busy === 'yes'} onPress={() => { void run('yes', () => onAnswer(true)); }} testID={`${testID}-yes`} />
          <CrayonButton label={t('couple.plan_no')} variant="secondary" disabled={busy !== null} onPress={() => setDeclining(true)} testID={`${testID}-no`} />
        </>
      )}
      {!ask.mine && declining && (
        <>
          <CrayonButton label={t('couple.plan_no_send')} loading={busy === 'no'} onPress={() => { void run('no', () => onAnswer(false, reason)); }} testID={`${testID}-no-send`} />
          <CrayonButton label={t('common.back')} variant="secondary" disabled={busy !== null} onPress={() => setDeclining(false)} testID={`${testID}-no-back`} />
        </>
      )}
      {ask.mine && !answered && (
        <CrayonButton label={t('couple.plan_cancel')} variant="secondary" loading={busy === 'cancel'} onPress={() => { void run('cancel', onCancel); }} testID={`${testID}-cancel`} />
      )}
      {answered && (
        <>
          {ask.status === 'declined' && again?.(busy !== null)}
          <CrayonButton
            label={t('common.ok')}
            variant={ask.status === 'declined' && again ? 'secondary' : 'primary'}
            loading={busy === 'clear'}
            onPress={() => { void run('clear', onClear); }}
            testID={`${testID}-ok`}
          />
        </>
      )}
    </CrayonSheet>
  );
}

const styles = StyleSheet.create({
  top: { gap: 6, alignItems: 'center', paddingBottom: 4 },
  head: { fontSize: 15, color: CRAYON.ink, textAlign: 'center' },
  title: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 28, color: CRAYON.ink, textAlign: 'center' },
  reason: { paddingHorizontal: 16, paddingVertical: 14 },
  reasonText: { fontSize: 16, lineHeight: 24, color: CRAYON.ink },
  input: {
    borderWidth: 2, borderColor: CRAYON.ink, borderRadius: 14, backgroundColor: CRAYON.card,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: CRAYON.ink, minHeight: 84, textAlignVertical: 'top',
  },
  error: { fontSize: 14, color: CRAYON.danger, textAlign: 'center' },
});
