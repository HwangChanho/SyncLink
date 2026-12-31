/**
 * PlanSheet — 약속 하나를 누르면 여는 시트. 답하기·거두기·확인은 AnswerSheet 가 맡고,
 * 여기서는 언제인지와, 안 된다고 했을 때의 «다른 날로 다시 묻기»를 더한다.
 */
import { StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CRAYON } from '@/constants/coupleTheme';
import type { DatePlan } from '@/lib/datePlan';
import { formatEventWhen } from '@/lib/eventWhen';
import { answerPlan, cancelPlan, clearPlan } from '@/services/datePlanService';
import { AnswerSheet } from './AnswerSheet';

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

export function PlanSheet({ plan, partnerName, onClose, onChanged, onAskAgain }: PlanSheetProps) {
  const { t, i18n } = useTranslation();
  return (
    <AnswerSheet
      ask={plan}
      fromLine={t('couple.plan_from', { name: partnerName })}
      noLine={t('couple.plan_no_from', { name: partnerName })}
      partnerName={partnerName}
      goneText={t('couple.plan_gone')}
      testID="couple-plan"
      onAnswer={(ok, reason) => answerPlan(plan.id, ok, reason)}
      onCancel={() => cancelPlan(plan.id)}
      onClear={() => clearPlan(plan.id)}
      onClose={onClose}
      onChanged={onChanged}
      again={(busy) => <CrayonButton label={t('couple.plan_again')} disabled={busy} onPress={onAskAgain} testID="couple-plan-again" />}
    >
      <Text style={styles.when}>{formatEventWhen(plan.startAt, plan.allDay ? plan.endAt : null, plan.allDay, i18n.language)}</Text>
    </AnswerSheet>
  );
}

const styles = StyleSheet.create({
  when: { fontSize: 16, fontWeight: '700', color: CRAYON.ink, textAlign: 'center' },
});
