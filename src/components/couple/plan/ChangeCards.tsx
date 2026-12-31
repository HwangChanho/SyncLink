/**
 * ChangeCards — 상대 일정을 바꾸자(지우자)고 묻고 답하는 카드들(111). 홈과 캘린더 맨 위, 약속 카드 옆에 놓는다.
 * 없으면 아무것도 그리지 않는다. 답할 것·답이 온 것은 버터색 바탕, 기다리는 것은 흰 바탕. 누르면 ChangeSheet.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CRAYON } from '@/constants/coupleTheme';
import { useAskList } from '@/hooks/useAskList';
import { sortPlans } from '@/lib/datePlan';
import type { EventChange } from '@/lib/eventChange';
import { listEventChanges } from '@/services/eventChangeService';
import { syncReminderSchedule } from '@/services/reminderService';
import { ChangeSheet } from './ChangeSheet';

export interface ChangeCardsProps {
  spaceId: string;
  partnerName: string;
  /** 누구든 좋다고 해서 일정이 바뀌었다 — 화면의 일정을 다시 읽는다 */
  onEventsChanged: () => void;
}

const read = async (spaceId: string): Promise<EventChange[]> => sortPlans(await listEventChanges(spaceId));

export function ChangeCards({ spaceId, partnerName, onEventsChanged }: ChangeCardsProps) {
  const { t } = useTranslation();
  const { list, reload } = useAskList('changes', spaceId, read);
  const [open, setOpen] = useState<EventChange | null>(null);

  /** 일정이 바뀌었다 — 화면의 일정과 이 기기의 알림을 맞춘다(못 걸어도 앱이 다시 앞으로 올 때 맞춘다) */
  const changed = useCallback(() => {
    onEventsChanged();
    void syncReminderSchedule().catch(() => undefined);
  }, [onEventsChanged]);

  // 내가 물은 것에 상대가 좋다고 했다 — 화면을 보고 있는 중이면 아무도 일정을 다시 읽지 않는다
  const yes = list.filter((c) => c.status === 'accepted').map((c) => c.id).join();
  const seenYes = useRef(yes);
  useEffect(() => {
    if (yes === seenYes.current) return;
    seenYes.current = yes;
    if (yes) changed();
  }, [yes, changed]);

  /** 카드 윗줄 — 누가 무엇을 했나 */
  const line = (c: EventChange): string => {
    if (c.status === 'accepted') return t('couple.plan_yes_from', { name: partnerName });
    if (c.status === 'declined') return t('couple.change_no_from', { name: partnerName });
    if (c.mine) return t('couple.plan_waiting', { name: partnerName });
    return t(c.kind === 'delete' ? 'couple.change_del_from' : 'couple.change_from', { name: partnerName });
  };

  return (
    <>
      {list.map((c) => {
        const waiting = c.mine && c.status === 'pending';
        return (
          <Pressable key={c.id} onPress={() => setOpen(c)} style={({ pressed }) => pressed && styles.pressed} accessibilityRole="button" testID="couple-change-card">
            <CrayonBox seed={39} fill={waiting ? CRAYON.card : CRAYON.highlight} style={styles.card}>
              <Ionicons name={c.kind === 'delete' ? 'trash-outline' : 'create-outline'} size={24} color={CRAYON.ink} />
              <View style={styles.body}>
                <Text style={styles.line} numberOfLines={2}>{line(c)}</Text>
                <Text style={styles.title} numberOfLines={1}>{c.title}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={CRAYON.ink} />
            </CrayonBox>
          </Pressable>
        );
      })}
      {open && (
        <ChangeSheet
          key={open.id}
          change={open}
          partnerName={partnerName}
          onClose={() => setOpen(null)}
          onChanged={(isYes) => { void reload(); if (isYes) changed(); }}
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
