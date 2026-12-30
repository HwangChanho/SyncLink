/**
 * 기념일(2.2) — 다가오는 기념일 보기·고르기·넣기·고치기·지우기.
 *
 * 홈의 기념일 카드·마이의 «기념일»·기념일 알림에서 열린다.
 *   - 위 카드: 100일 단위·주년(사귄 날로 저절로) + 직접 넣은 것, 가까운 순. 내가 넣은 줄(연필)을 누르면 고친다
 *   - 아래 카드: 저절로 세는 것 켜고 끄기 — 이 휴대폰에만(stores/milestonePrefsStore)
 *   - 넣기·고치기는 목록 자리에 적는 칸으로 바뀐다. 시트로 띄우지 않는다 — 날짜 고르기도 창이라 창 위에 창이 된다
 *   - 고치기·지우기는 내가 넣은 것만(서버 규칙), 지우기는 사진처럼 두 번 누른다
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
  addAnniversary, ANNIVERSARY_TITLE_MAX, birthdayTitle, deleteAnniversary, listCoupleAnniversaries, myPartnerBirthday, updateAnniversary,
  type AnniversaryInput, type CoupleAnniversary,
} from '@/services/coupleAnniversaryService';
import type { CoupleSummary } from '@/services/coupleService';
import { syncMilestoneReminders } from '@/services/milestoneReminderService';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';
import { setAutoMilestones, useAutoMilestones } from '@/stores/milestonePrefsStore';
import { withWait } from '@/stores/waitStore';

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
  const myName = useAuthStore((s) => s.user?.nickname) || t('couple.me');
  const auto = useAutoMilestones(couple.spaceId);
  const { spaceId, startedOn } = couple;
  const [items, setItems] = useState<CoupleAnniversary[] | null>(() => recall('anniversaries', spaceId) ?? null);
  const [failed, setFailed] = useState(false);
  /** 적는 칸 — null 닫힘 · 'new' 넣기 · 기념일 = 고치기 */
  const [editing, setEditing] = useState<CoupleAnniversary | 'new' | null>(null);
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

  /** 기념일이 바뀌었으니 기기 알림도 맞춘다 */
  const syncReminders = () => {
    syncMilestoneReminders(useCoupleStore.getState().couples, t).catch((error: unknown) => {
      void logError({ context: 'milestoneReminders.sync', error });
    });
  };

  /** 저절로 세는 것 켜고 끄기 */
  const pickAuto = (part: { days?: boolean; years?: boolean }) => {
    setAutoMilestones(spaceId, part).then(syncReminders).catch((error: unknown) => {
      void logError({ context: 'couple.anniversary.auto', error });
    });
  };

  /** 넣기·고치기·지우기 공통 — 끝나면 다시 읽고 적는 칸을 닫는다 */
  const change = (work: () => Promise<unknown>): Promise<void> => withWait(async () => {
    setBusy(true);
    setFailed(false);
    try {
      await work();
      await load();
      syncReminders();
      setEditing(null);
    } catch (error) {
      void logError({ context: 'couple.anniversary.change', error });
      setFailed(true);
    } finally {
      setBusy(false);
    }
  });

  const lines = useMemo<Line[]>(() => {
    const counted = upcomingMilestones(startedOn, [], new Date(), auto).map((m): Line => ({ key: m.kind, milestone: m, item: null }));
    const custom = (items ?? []).map((item): Line => ({ key: item.id, milestone: nextMilestone(null, [item]), item }));
    // 이미 지난 한 번뿐인 기념일(milestone 없음)은 맨 아래
    const left = (l: Line) => l.milestone?.daysLeft ?? Infinity;
    return [...counted, ...custom].sort((a, b) => (left(a) === left(b) ? 0 : left(a) - left(b)));
  }, [startedOn, items, auto]);

  if (editing) {
    const item = editing === 'new' ? null : editing;
    // 상대 생일은 하나만 — 이미 넣었으면 고를 이름에서 뺀다(목록에서 고친다)
    const birthday = birthdayTitle(spaceId).slice(0, ANNIVERSARY_TITLE_MAX);
    const partnerIdea = myPartnerBirthday(items) ? [] : [birthday];
    return (
      <CrayonScreen
        title={item ? t('couple.a_edit') : t('couple.a_add')}
        onBack={() => { setEditing(null); setFailed(false); }}
        testID="couple-anniversary-edit"
      >
        <AnniversaryForm
          item={item}
          ideas={[...partnerIdea, t('couple.a_birthday', { name: myName }), t('couple.a_met'), t('couple.a_wedding')]}
          birthday={birthday}
          busy={busy}
          onSave={(input) => { void change(() => (item ? updateAnniversary(item, input) : addAnniversary(spaceId, input))); }}
          onDelete={item ? () => { void change(() => deleteAnniversary(item.id)); } : undefined}
        />
        {failed && <Text style={styles.notice}>{t('couple.err_unknown')}</Text>}
      </CrayonScreen>
    );
  }

  return (
    <CrayonScreen title={t('couple.a_title')} testID="couple-anniversaries">
      <PartnerTag />
      {items === null && <ActivityIndicator color={CRAYON.coral} />}
      {items !== null && lines.length > 0 && (
        <CrayonBox seed={61} style={SETTINGS_CARD}>
          {lines.map(({ key, milestone, item }, i) => {
            const mine = item !== null && item.createdBy === myId;
            const dday = milestone && (milestone.daysLeft === 0 ? t('couple.h_today') : `D-${milestone.daysLeft}`);
            return (
              <CrayonRow
                key={key}
                label={milestone ? milestoneLabel(milestone, t) : item?.title ?? ''}
                sub={formatDay(milestone?.date ?? item?.date ?? '', i18n.language)}
                last={i === lines.length - 1}
                onPress={mine ? () => setEditing(item) : undefined}
                testID={mine ? 'couple-anniversary-mine' : undefined}
                right={(
                  <View style={styles.right}>
                    {dday && <Text style={[styles.dday, milestone.daysLeft === 0 && styles.today]}>{dday}</Text>}
                    {mine && <Ionicons name="pencil" size={18} color={CRAYON.inkSub} accessibilityLabel={t('couple.a_edit')} />}
                  </View>
                )}
              />
            );
          })}
        </CrayonBox>
      )}
      {failed && <Text style={styles.notice}>{t('couple.err_unknown')}</Text>}
      <CrayonButton label={t('couple.a_add')} onPress={() => setEditing('new')} testID="couple-anniversary-open" />
      {startedOn && (
        <CrayonBox seed={62} style={SETTINGS_CARD}>
          <CrayonRow
            label={t('couple.a_auto_days')}
            right={<CrayonSwitch value={auto.days} onChange={(days) => pickAuto({ days })} label={t('couple.a_auto_days')} testID="couple-anniversary-auto-days" />}
          />
          <CrayonRow
            label={t('couple.a_auto_years')}
            right={<CrayonSwitch value={auto.years} onChange={(years) => pickAuto({ years })} label={t('couple.a_auto_years')} testID="couple-anniversary-auto-years" />}
            last
          />
        </CrayonBox>
      )}
    </CrayonScreen>
  );
}

/**
 * 기념일 적는 칸 — 이름(고르거나 직접 씀)·날짜·매년.
 * @param item     - 고칠 기념일. null 이면 새로 넣기
 * @param ideas    - 새로 넣을 때 눌러 채우는 이름들
 * @param birthday - 상대 생일의 이름. 이 이름 그대로 저장하면 상대 생일로 넣는다
 * @param onDelete - 지우기(고칠 때만). 두 번 눌러야 불린다
 */
function AnniversaryForm({ item, ideas, birthday, busy, onSave, onDelete }: {
  item: CoupleAnniversary | null;
  ideas: readonly string[];
  birthday: string;
  busy: boolean;
  onSave: (input: AnniversaryInput) => void;
  onDelete?: (() => void) | undefined;
}) {
  const { t, i18n } = useTranslation();
  const [title, setTitle] = useState(item?.partnerBirthday ? birthday : item?.title ?? '');
  const [date, setDate] = useState(() => item?.date ?? formatLocalDate(new Date()));
  const [yearly, setYearly] = useState(item?.repeatYearly ?? true);
  /** 지우기를 한 번 눌렀나 */
  const [asking, setAsking] = useState(false);
  const name = title.trim();

  return (
    <>
      <CrayonBox seed={63} style={styles.form} testID="couple-anniversary-form">
        {!item && (
          <View style={styles.ideas}>
            {ideas.map((idea) => (
              <Pressable
                key={idea}
                onPress={() => setTitle(idea.slice(0, ANNIVERSARY_TITLE_MAX))}
                style={({ pressed }) => [styles.idea, idea === title && styles.ideaOn, pressed && styles.pressed]}
                accessibilityRole="button"
                testID="couple-anniversary-idea"
              >
                <Text style={styles.ideaText}>{idea}</Text>
              </Pressable>
            ))}
          </View>
        )}
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder={t('couple.a_placeholder')}
          placeholderTextColor={CRAYON.inkSub}
          maxLength={ANNIVERSARY_TITLE_MAX}
          style={styles.input}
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
      </CrayonBox>
      <CrayonButton
        label={t('common.save')}
        onPress={() => onSave({ title: name, date, repeatYearly: yearly, partnerBirthday: name === birthday })}
        disabled={!name}
        loading={busy}
        testID="couple-anniversary-save"
      />
      {onDelete && (
        <CrayonButton
          label={asking ? t('couple.p_delete_confirm') : t('couple.p_delete')}
          variant="danger"
          onPress={() => { if (asking) onDelete(); else setAsking(true); }}
          disabled={busy}
          testID="couple-anniversary-delete"
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  right: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dday: { fontSize: 16, fontWeight: '700', color: CRAYON.ink },
  today: { color: CRAYON.coral },
  pressed: { opacity: 0.6 },
  notice: { fontSize: 13, color: CRAYON.danger, textAlign: 'center' },
  form: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 18, gap: 6 },
  ideas: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 8 },
  idea: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 22, backgroundColor: CRAYON.envelope, borderWidth: 1.5, borderColor: CRAYON.divider },
  ideaOn: { backgroundColor: CRAYON.highlight, borderColor: CRAYON.ink },
  ideaText: { fontSize: 14, color: CRAYON.ink },
  input: {
    borderWidth: 2, borderColor: CRAYON.ink, borderRadius: 14, backgroundColor: CRAYON.card,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: CRAYON.ink,
  },
});
