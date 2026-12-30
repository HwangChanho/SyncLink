/**
 * PlanSheet — 약속 하나를 누르면 여는 시트.
 *   - 받은 약속: «좋아요» · «안 돼요»(누르면 이유 칸 — 비워도 보낼 수 있다)
 *   - 내가 청하고 기다리는 약속: «거두기»
 *   - 답이 온 약속: 결과와 이유 · «확인» · 안 된다고 했으면 «다른 날로 다시 묻기»
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { NO_WEB_OUTLINE, Text, TextInput } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonSheet } from '@/components/couple/CrayonSheet';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { REASON_MAX, type DatePlan } from '@/lib/datePlan';
import { formatEventWhen } from '@/lib/eventWhen';
import { answerPlan, cancelPlan, clearPlan, PlanGoneError } from '@/services/datePlanService';

export interface PlanSheetProps {
  /** 누른 약속 — 부르는 쪽이 열 때만 그린다 */
  plan: DatePlan;
  partnerName: string;
  onClose: () => void;
  /** 서버에서 바뀌었다 — booked 면 둘의 일정도 새로 생겼다 */
  onChanged: (booked: boolean) => void;
  /** 다른 날로 다시 묻기 */
  onAskAgain: () => void;
}

type Work = 'yes' | 'no' | 'cancel' | 'clear';

export function PlanSheet({ plan, partnerName, onClose, onChanged, onAskAgain }: PlanSheetProps) {
  const { t, i18n } = useTranslation();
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
      setNotice(t(error instanceof PlanGoneError ? 'couple.plan_gone' : 'couple.err_unknown'));
      // 거둔 약속이면 뒤의 목록에서도 사라지게
      if (error instanceof PlanGoneError) onChanged(false);
      setBusy(null);
    }
  };

  const answered = plan.status !== 'pending';
  let head = t('couple.plan_from', { name: partnerName });
  if (plan.mine) head = t('couple.plan_waiting', { name: partnerName });
  if (plan.status === 'accepted') head = t('couple.plan_yes_from', { name: partnerName });
  if (plan.status === 'declined') head = t('couple.plan_no_from', { name: partnerName });

  return (
    <CrayonSheet visible onClose={() => { if (!busy) onClose(); }} testID="couple-plan-sheet">
      <View style={styles.top}>
        <Text style={styles.head}>{head}</Text>
        <Text style={styles.title} accessibilityRole="header" lineBreakStrategyIOS="hangul-word">{plan.title}</Text>
        <Text style={styles.when}>{formatEventWhen(plan.startAt, plan.allDay ? plan.endAt : null, plan.allDay, i18n.language)}</Text>
      </View>

      {plan.reason && (
        <CrayonBox seed={37} fill={CRAYON.highlight} style={styles.reason}>
          <Text style={styles.reasonText} testID="couple-plan-reason-text">{plan.reason}</Text>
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
          testID="couple-plan-reason"
        />
      )}
      {notice && <Text style={styles.error} testID="couple-plan-notice">{notice}</Text>}

      {!plan.mine && !declining && (
        <>
          <CrayonButton label={t('couple.plan_yes')} loading={busy === 'yes'} onPress={() => { void run('yes', () => answerPlan(plan.id, true)); }} testID="couple-plan-yes" />
          <CrayonButton label={t('couple.plan_no')} variant="secondary" disabled={busy !== null} onPress={() => setDeclining(true)} testID="couple-plan-no" />
        </>
      )}
      {!plan.mine && declining && (
        <>
          <CrayonButton label={t('couple.plan_no_send')} loading={busy === 'no'} onPress={() => { void run('no', () => answerPlan(plan.id, false, reason)); }} testID="couple-plan-no-send" />
          <CrayonButton label={t('common.back')} variant="secondary" disabled={busy !== null} onPress={() => setDeclining(false)} testID="couple-plan-no-back" />
        </>
      )}
      {plan.mine && !answered && (
        <CrayonButton label={t('couple.plan_cancel')} variant="secondary" loading={busy === 'cancel'} onPress={() => { void run('cancel', () => cancelPlan(plan.id)); }} testID="couple-plan-cancel" />
      )}
      {answered && (
        <>
          {plan.status === 'declined' && (
            <CrayonButton label={t('couple.plan_again')} disabled={busy !== null} onPress={onAskAgain} testID="couple-plan-again" />
          )}
          <CrayonButton
            label={t('common.ok')}
            variant={plan.status === 'declined' ? 'secondary' : 'primary'}
            loading={busy === 'clear'}
            onPress={() => { void run('clear', () => clearPlan(plan.id)); }}
            testID="couple-plan-ok"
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
  when: { fontSize: 16, fontWeight: '700', color: CRAYON.ink, textAlign: 'center' },
  reason: { paddingHorizontal: 16, paddingVertical: 14 },
  reasonText: { fontSize: 16, lineHeight: 24, color: CRAYON.ink },
  input: {
    borderWidth: 2, borderColor: CRAYON.ink, borderRadius: 14, backgroundColor: CRAYON.card,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: CRAYON.ink, minHeight: 84, textAlignVertical: 'top',
  },
  error: { fontSize: 14, color: CRAYON.danger, textAlign: 'center' },
});
