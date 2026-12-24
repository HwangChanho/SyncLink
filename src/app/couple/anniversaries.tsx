/**
 * 기념일(2.2) — 다가오는 기념일과 직접 넣기.
 *
 * 홈의 기념일 카드·마이의 «기념일»·기념일 알림에서 열린다.
 *   - 위 카드: 100일 단위·주년(사귄 날로 저절로) + 직접 넣은 것, 가까운 순
 *   - 아래: «기념일 넣기» → 그 자리에서 이름·날짜·매년. 시트로 띄우지 않는다 — 날짜 고르기도 창이라 창 위에 창이 된다
 *   - 지우기는 내가 넣은 것만(서버 규칙), 사진처럼 두 번 눌러 지운다
 */
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Text, TextInput } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonRow } from '@/components/couple/CrayonRow';
import { CrayonScreen } from '@/components/couple/CrayonScreen';
import { CrayonSwitch } from '@/components/couple/CrayonSwitch';
import { NoCouple } from '@/components/couple/NoCouple';
import { PartnerTag } from '@/components/couple/PartnerTag';
import { StartedOnPicker } from '@/components/couple/home/StartedOnPicker';
import { CRAYON, SETTINGS_CARD } from '@/constants/coupleTheme';
import { formatDay, formatLocalDate } from '@/lib/coupleDays';
import { nextMilestone, upcomingMilestones, type Milestone } from '@/lib/coupleMilestones';
import { logError } from '@/lib/errorLogger';
import { milestoneLabel } from '@/lib/milestoneText';
import { recall, remember } from '@/lib/spaceCache';
import {
  addAnniversary, ANNIVERSARY_TITLE_MAX, deleteAnniversary, listCoupleAnniversaries, type CoupleAnniversary,
} from '@/services/coupleAnniversaryService';
import type { CoupleSummary } from '@/services/coupleService';
import { syncMilestoneReminders } from '@/services/milestoneReminderService';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';

export default function AnniversariesScreen() {
  const couple = useCoupleStore((s) => s.couple);
  if (!couple) return <NoCouple />;
  return <Anniversaries key={couple.spaceId} couple={couple} />;
}

/** 화면 한 줄 — 저절로 세는 것(item 없음)과 직접 넣은 것 */
interface Line { key: string; milestone: Milestone | null; item: CoupleAnniversary | null }

function Anniversaries({ couple }: { couple: CoupleSummary }) {
  const { t, i18n } = useTranslation();
  const myId = useAuthStore((s) => s.user?.id);
  const { spaceId, startedOn } = couple;
  const [items, setItems] = useState<CoupleAnniversary[] | null>(() => recall('anniversaries', spaceId) ?? null);
  const [failed, setFailed] = useState(false);
  /** 한 번 눌러 지우기를 기다리는 것 */
  const [asking, setAsking] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const list = await listCoupleAnniversaries(spaceId);
      remember('anniversaries', spaceId, list);
      setItems(list);
      setFailed(false);
    } catch {
      setItems((old) => old ?? []);
      setFailed(true);
    }
  }, [spaceId]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  /** 넣기·지우기 공통 — 끝나면 다시 읽고 알림도 맞춘다. 성공하면 true */
  const change = async (work: () => Promise<void>): Promise<boolean> => {
    setBusy(true);
    setFailed(false);
    try {
      await work();
      await load();
      syncMilestoneReminders(useCoupleStore.getState().couples, t).catch((error: unknown) => {
        void logError({ context: 'milestoneReminders.sync', error });
      });
      return true;
    } catch (error) {
      void logError({ context: 'couple.anniversary.change', error });
      setFailed(true);
      return false;
    } finally {
      setBusy(false);
      setAsking(null);
    }
  };

  const lines = useMemo<Line[]>(() => {
    const counted = upcomingMilestones(startedOn, []).map((m): Line => ({ key: m.kind, milestone: m, item: null }));
    const custom = (items ?? []).map((item): Line => ({ key: item.id, milestone: nextMilestone(null, [item]), item }));
    // 이미 지난 한 번뿐인 기념일(milestone 없음)은 맨 아래
    const left = (l: Line) => l.milestone?.daysLeft ?? Infinity;
    return [...counted, ...custom].sort((a, b) => (left(a) === left(b) ? 0 : left(a) - left(b)));
  }, [startedOn, items]);

  return (
    <CrayonScreen title={t('couple.a_title')} testID="couple-anniversaries">
      <PartnerTag />
      {items === null && <ActivityIndicator color={CRAYON.coral} />}
      {items !== null && lines.length > 0 && (
        <CrayonBox seed={61} style={SETTINGS_CARD}>
          {lines.map(({ key, milestone, item }, i) => {
            const label = milestone ? milestoneLabel(milestone, t) : item?.title ?? '';
            const date = formatDay(milestone?.date ?? item?.date ?? '', i18n.language);
            const mine = item !== null && item.createdBy === myId;
            return (
              <CrayonRow
                key={key}
                label={label}
                sub={asking === key ? t('couple.p_delete_confirm') : date}
                last={i === lines.length - 1}
                right={(
                  <View style={styles.right}>
                    {milestone && (
                      <Text style={[styles.dday, milestone.daysLeft === 0 && styles.today]}>
                        {milestone.daysLeft === 0 ? t('couple.h_today') : `D-${milestone.daysLeft}`}
                      </Text>
                    )}
                    {mine && (
                      <Pressable
                        onPress={() => { if (asking === key) void change(() => deleteAnniversary(item.id)); else setAsking(key); }}
                        disabled={busy}
                        style={({ pressed }) => [styles.trash, pressed && styles.pressed]}
                        accessibilityRole="button"
                        accessibilityLabel={`${t('couple.p_delete')}, ${label}`}
                        testID="couple-anniversary-delete"
                      >
                        <Ionicons name="trash-outline" size={20} color={asking === key ? CRAYON.danger : CRAYON.inkSub} />
                      </Pressable>
                    )}
                  </View>
                )}
              />
            );
          })}
        </CrayonBox>
      )}
      {failed && <Text style={styles.notice}>{t('couple.err_unknown')}</Text>}
      <AddForm busy={busy} onAdd={(input) => change(() => addAnniversary(spaceId, input))} />
    </CrayonScreen>
  );
}

/** «기념일 넣기» 단추 → 누르면 그 자리에 적는 칸 */
function AddForm({ busy, onAdd }: {
  busy: boolean;
  onAdd: (input: { title: string; date: string; repeatYearly: boolean }) => Promise<boolean>;
}) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [date, setDate] = useState(() => formatLocalDate(new Date()));
  const [yearly, setYearly] = useState(true);

  if (!open) {
    return <CrayonButton label={t('couple.a_add')} onPress={() => setOpen(true)} testID="couple-anniversary-open" />;
  }
  const name = title.trim();
  const save = async () => {
    if (!name || busy || !(await onAdd({ title: name, date, repeatYearly: yearly }))) return;
    setTitle('');
    setOpen(false);
  };
  return (
    <CrayonBox seed={63} style={styles.form} testID="couple-anniversary-form">
      <TextInput
        value={title}
        onChangeText={setTitle}
        placeholder={t('couple.a_placeholder')}
        placeholderTextColor={CRAYON.inkSub}
        maxLength={ANNIVERSARY_TITLE_MAX}
        style={styles.input}
        autoFocus
        returnKeyType="done"
        testID="couple-anniversary-title"
      />
      <StartedOnPicker value={date} saving={false} onPick={setDate} allowFuture testID="couple-anniversary-date">
        <CrayonRow label={t('couple.a_date')} value={formatDay(date, i18n.language)} />
      </StartedOnPicker>
      <CrayonRow
        label={t('couple.a_yearly')}
        right={<CrayonSwitch value={yearly} onChange={setYearly} label={t('couple.a_yearly')} testID="couple-anniversary-yearly" />}
        last
      />
      <CrayonButton label={t('common.save')} onPress={() => { void save(); }} disabled={!name} loading={busy} testID="couple-anniversary-save" />
    </CrayonBox>
  );
}

const styles = StyleSheet.create({
  right: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  dday: { fontSize: 16, fontWeight: '700', color: CRAYON.ink },
  today: { color: CRAYON.coral },
  trash: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -12 },
  pressed: { opacity: 0.6 },
  notice: { fontSize: 13, color: CRAYON.danger, textAlign: 'center' },
  form: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 18, gap: 6 },
  input: {
    borderWidth: 2, borderColor: CRAYON.ink, borderRadius: 14, backgroundColor: CRAYON.card,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: CRAYON.ink,
  },
});
