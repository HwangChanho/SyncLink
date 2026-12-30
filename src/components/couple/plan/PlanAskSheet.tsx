/**
 * PlanAskSheet — 약속을 청하는 시트. 무엇을 + 언제(고른 날 하루 종일, 끄면 시각) → 보내기.
 * 보내면 상대에게 알림이 가고, 좋다고 하면 둘의 일정이 된다. 실패하면 열린 채로 한 줄 알린다(쓴 글은 그대로).
 */
import { useState } from 'react';
import { StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { NO_WEB_OUTLINE, Text, TextInput } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonRow } from '@/components/couple/CrayonRow';
import { CrayonSheet } from '@/components/couple/CrayonSheet';
import { CrayonSwitch } from '@/components/couple/CrayonSwitch';
import { WhenRow } from '@/components/couple/event/WhenRow';
import { CRAYON, SETTINGS_CARD } from '@/constants/coupleTheme';
import { useSheetFocus } from '@/hooks/useSheetFocus';
import { planDraft } from '@/lib/datePlan';
import { withAllDay, withStart } from '@/lib/eventDraft';
import { PlanLimitError, sendPlan } from '@/services/datePlanService';

export interface PlanAskSheetProps {
  spaceId: string;
  partnerName: string;
  /** 고른 날 'YYYY-MM-DD' — 시트를 열 때마다 새로 그린다(부르는 쪽이 열 때만 그린다) */
  dayKey: string;
  /** 다시 물을 때 미리 적어 둘 것 */
  title?: string | undefined;
  onClose: () => void;
  /** 보냈다 — 시트는 이 안에서 닫힌다 */
  onSent: () => void;
}

export function PlanAskSheet({ spaceId, partnerName, dayKey, title = '', onClose, onSent }: PlanAskSheetProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(() => planDraft(dayKey, title));
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const focus = useSheetFocus();
  /** 지난 때는 청할 수 없다(서버도 거절한다) */
  const past = draft.endAt.getTime() <= Date.now();

  const send = async () => {
    if (busy || past || draft.title.trim() === '') return;
    setBusy(true);
    setNotice(null);
    try {
      await sendPlan(spaceId, draft);
      onClose();
      onSent();
    } catch (error) {
      setNotice(t(error instanceof PlanLimitError ? 'couple.plan_limit' : 'couple.err_unknown'));
      setBusy(false);
    }
  };

  return (
    <CrayonSheet visible onClose={() => { if (!busy) onClose(); }} onShown={focus.onShown} testID="couple-plan-ask">
      <Text style={styles.head} accessibilityRole="header">{t('couple.plan_ask_title', { name: partnerName })}</Text>
      <TextInput
        ref={focus.input}
        value={draft.title}
        onChangeText={(v) => setDraft({ ...draft, title: v })}
        placeholder={t('couple.plan_what')}
        placeholderTextColor={CRAYON.inkSub}
        accessibilityLabel={t('couple.plan_what')}
        style={[styles.input, NO_WEB_OUTLINE]}
        autoFocus={focus.autoFocus}
        returnKeyType="done"
        maxLength={200}
        testID="couple-plan-title"
      />
      <CrayonBox seed={36} style={SETTINGS_CARD}>
        <WhenRow
          label={t('couple.plan_when')}
          value={draft.startAt}
          allDay={draft.allDay}
          min={new Date()}
          onPick={(d) => setDraft(withStart(draft, d))}
          testID="couple-plan-when"
        />
        <CrayonRow
          label={t('event.form.all_day')}
          right={<CrayonSwitch value={draft.allDay} onChange={(v) => setDraft(withAllDay(draft, v))} label={t('event.form.all_day')} testID="couple-plan-all-day" />}
          last
        />
      </CrayonBox>
      {(notice || past) && <Text style={styles.error} testID="couple-plan-notice">{notice ?? t('couple.plan_past')}</Text>}
      <CrayonButton label={t('couple.plan_send')} onPress={() => { void send(); }} disabled={past || draft.title.trim() === ''} loading={busy} testID="couple-plan-send" />
    </CrayonSheet>
  );
}

const styles = StyleSheet.create({
  head: { fontSize: 17, fontWeight: '700', color: CRAYON.ink },
  input: {
    borderWidth: 2, borderColor: CRAYON.ink, borderRadius: 14, backgroundColor: CRAYON.card,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: CRAYON.ink,
  },
  error: { fontSize: 14, color: CRAYON.danger },
});
