/**
 * PlanCards — 아직 볼 것이 남은 약속들. 홈과 캘린더 맨 위에 같은 모습으로 놓는다. 없으면 아무것도 그리지 않는다.
 * 답할 것·답이 온 것은 버터색 바탕, 기다리는 것은 흰 바탕. 누르면 PlanSheet.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CRAYON } from '@/constants/coupleTheme';
import { formatLocalDate } from '@/lib/coupleDays';
import type { DatePlan } from '@/lib/datePlan';
import { formatEventWhen } from '@/lib/eventWhen';
import { clearPlan } from '@/services/datePlanService';
import { syncReminderSchedule } from '@/services/reminderService';
import { SHEET_CLOSE_MS } from '@/stores/myNameStore';
import { PlanAskSheet } from './PlanAskSheet';
import { PlanSheet } from './PlanSheet';

export interface PlanCardsProps {
  spaceId: string;
  partnerName: string;
  plans: readonly DatePlan[];
  reload: () => Promise<void>;
  /** 누구든 좋다고 해서 둘의 일정이 생겼다 — 화면의 일정을 다시 읽는다 */
  onBooked: () => void;
}

export function PlanCards({ spaceId, partnerName, plans, reload, onBooked }: PlanCardsProps) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState<DatePlan | null>(null);
  /** 다른 날로 다시 묻는 중인 약속 */
  const [again, setAgain] = useState<DatePlan | null>(null);

  /** 둘의 일정이 생겼다 — 화면의 일정과 이 기기의 알림을 맞춘다(못 걸어도 앱이 다시 앞으로 올 때 맞춘다) */
  const booked = useCallback(() => {
    onBooked();
    void syncReminderSchedule().catch(() => undefined);
  }, [onBooked]);

  // 내가 청한 것에 상대가 좋다고 했다 — 화면을 보고 있는 중이면 아무도 일정을 다시 읽지 않는다
  const yes = plans.filter((p) => p.status === 'accepted').map((p) => p.id).join();
  const seenYes = useRef(yes);
  useEffect(() => {
    if (yes === seenYes.current) return;
    seenYes.current = yes;
    if (yes) booked();
  }, [yes, booked]);

  /** 카드 윗줄 — 누가 무엇을 했나 */
  const line = (p: DatePlan): string => {
    if (p.status === 'accepted') return t('couple.plan_yes_from', { name: partnerName });
    if (p.status === 'declined') return t('couple.plan_no_from', { name: partnerName });
    return t(p.mine ? 'couple.plan_waiting' : 'couple.plan_from', { name: partnerName });
  };

  return (
    <>
      {plans.map((p) => {
        const waiting = p.mine && p.status === 'pending';
        return (
          <Pressable key={p.id} onPress={() => setOpen(p)} style={({ pressed }) => pressed && styles.pressed} accessibilityRole="button" testID="couple-plan-card">
            <CrayonBox seed={38} fill={waiting ? CRAYON.card : CRAYON.highlight} style={styles.card}>
              <Ionicons name={waiting ? 'hourglass-outline' : 'calendar-outline'} size={24} color={CRAYON.ink} />
              <View style={styles.body}>
                <Text style={styles.line} numberOfLines={2}>{line(p)}</Text>
                <Text style={styles.title} numberOfLines={1}>{p.title}</Text>
                <Text style={styles.line} numberOfLines={1}>{formatEventWhen(p.startAt, null, p.allDay, i18n.language)}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={CRAYON.ink} />
            </CrayonBox>
          </Pressable>
        );
      })}
      {open && (
        <PlanSheet
          key={open.id}
          plan={open}
          partnerName={partnerName}
          onClose={() => setOpen(null)}
          onChanged={(isBooked) => { void reload(); if (isBooked) booked(); }}
          onAskAgain={() => {
            setOpen(null);
            // 시트가 다 내려간 뒤에 연다 — iOS 는 닫히는 중에 다른 시트를 못 띄운다
            setTimeout(() => setAgain(open), SHEET_CLOSE_MS);
          }}
        />
      )}
      {again && (
        <PlanAskSheet
          spaceId={spaceId}
          partnerName={partnerName}
          dayKey={formatLocalDate(again.startAt)}
          title={again.title}
          onClose={() => setAgain(null)}
          // 새로 물었으니 지난 답은 치운다 — 못 치워도 «확인»으로 지울 수 있다
          onSent={() => { void clearPlan(again.id).catch(() => undefined).then(reload); }}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 18, paddingVertical: 14 },
  body: { flex: 1, gap: 2 },
  line: { fontSize: 14, color: CRAYON.ink },
  title: { fontSize: 17, fontWeight: '700', color: CRAYON.ink },
});
