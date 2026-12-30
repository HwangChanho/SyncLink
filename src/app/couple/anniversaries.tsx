/**
 * 디데이(2.2 «기념일» → 12-30 넓힘) — 다가오는 날 D-N · 지난 날 D+N 보기·넣기·고치기·지우기·홈에 고정.
 *
 * 홈의 기념일 카드·마이의 «기념일»·기념일 알림에서 열린다.
 *   - 위 카드: 100일 단위·주년(사귄 날로 저절로) + 직접 넣은 것, 가까운 순. 지난 한 번뿐인 날은 맨 아래에 D+N
 *     내가 넣은 줄(연필)을 누르면 고친다. 별 = 홈·위젯에 고정(이 휴대폰에만, 하나)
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
import { CrayonChip } from '@/components/couple/CrayonChip';
import { CrayonRow } from '@/components/couple/CrayonRow';
import { CrayonScreen } from '@/components/couple/CrayonScreen';
import { CrayonSwitch } from '@/components/couple/CrayonSwitch';
import { DdayMark } from '@/components/couple/DdayMark';
import { NoCouple } from '@/components/couple/NoCouple';
import { PartnerTag } from '@/components/couple/PartnerTag';
import { StartedOnPicker } from '@/components/couple/home/StartedOnPicker';
import { CRAYON, SETTINGS_CARD } from '@/constants/coupleTheme';
import { DDAY_ICONS, toDdayIcon, type DdayIcon } from '@/constants/ddayIcons';
import { formatDay, formatLocalDate } from '@/lib/coupleDays';
import { countedUp, ddayText, milestoneKey, upcomingMilestones, type Milestone } from '@/lib/coupleMilestones';
import { logError } from '@/lib/errorLogger';
import { DEFAULT_REMIND_DAYS } from '@/lib/milestoneReminders';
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
import { useWidgetCoupleStore } from '@/stores/widgetCoupleStore';
import { setAutoMilestones, setPinned, useAutoMilestones, usePinned } from '@/stores/milestonePrefsStore';
import { withWait } from '@/stores/waitStore';

export default function AnniversariesScreen() {
  const couple = useCoupleStore((s) => s.couple);
  if (!couple) return <NoCouple />;
  return <Anniversaries key={couple.spaceId} couple={couple} />;
}

/** 화면 한 줄 — 저절로 세는 것(item 없음)과 직접 넣은 것 */
interface Line { key: string; milestone: Milestone; item: CoupleAnniversary | null }

/** 눌러서 채우는 이름 하나 — 그림·반복도 함께 채운다 */
interface Idea { title: string; icon: DdayIcon; repeat: Repeat }
type Repeat = 'once' | 'monthly' | 'yearly';

/** 고를 수 있는 알림 때(며칠 전). DB 110 의 검사와 같아야 한다 */
const REMIND_CHOICES = [0, 1, 3, 7] as const;
const ICON_NAMES = Object.keys(DDAY_ICONS) as DdayIcon[];

function Anniversaries({ couple }: { couple: CoupleSummary }) {
  const { t, i18n } = useTranslation();
  const myId = useAuthStore((s) => s.user?.id);
  const myName = useAuthStore((s) => s.user?.nickname) || t('couple.me');
  const auto = useAutoMilestones(couple.spaceId);
  const pin = usePinned(couple.spaceId);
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
      // 홈으로 돌아가지 않고 앱을 닫아도 위젯이 맞게
      useWidgetCoupleStore.getState().setAnniversaries(spaceId, list);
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

  /** 홈·위젯에 고정 · 이미 고정된 것이면 푼다 */
  const togglePin = (key: string) => {
    setPinned(spaceId, key === pin ? null : key).catch((error: unknown) => {
      void logError({ context: 'couple.dday.pin', error });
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
    const now = new Date();
    const custom = items ?? [];
    const past = custom.map((item) => countedUp(item, now)).filter((m) => m !== null).sort((a, b) => b.daysLeft - a.daysLeft);
    return [...upcomingMilestones(startedOn, custom, now, auto), ...past].map((milestone): Line => {
      const key = milestoneKey(milestone);
      return { key, milestone, item: custom.find((a) => a.id === key) ?? null };
    });
  }, [startedOn, items, auto]);

  if (editing) {
    const item = editing === 'new' ? null : editing;
    // 상대 생일은 하나만 — 이미 넣었으면 고를 이름에서 뺀다(목록에서 고친다)
    const birthday = birthdayTitle(spaceId).slice(0, ANNIVERSARY_TITLE_MAX);
    const partnerIdea: Idea[] = myPartnerBirthday(items) ? [] : [{ title: birthday, icon: 'gift', repeat: 'yearly' }];
    return (
      <CrayonScreen
        title={item ? t('couple.a_edit') : t('couple.a_add')}
        onBack={() => { setEditing(null); setFailed(false); }}
        testID="couple-anniversary-edit"
      >
        <AnniversaryForm
          item={item}
          ideas={[
            ...partnerIdea,
            { title: t('couple.a_birthday', { name: myName }), icon: 'gift', repeat: 'yearly' },
            { title: t('couple.a_met'), icon: 'heart', repeat: 'yearly' },
            { title: t('couple.a_wedding'), icon: 'star', repeat: 'yearly' },
            { title: t('couple.a_trip'), icon: 'airplane', repeat: 'once' },
            { title: t('couple.a_exam'), icon: 'school', repeat: 'once' },
          ]}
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
            const label = milestoneLabel(milestone, t);
            const repeat = item?.repeatMonthly ? t('couple.a_monthly') : item?.repeatYearly ? t('couple.a_yearly') : null;
            const pinned = key === pin;
            return (
              <View key={key} style={styles.line} testID="couple-dday-line">
                <View style={styles.lineBody}>
                  <CrayonRow
                    icon={<DdayMark icon={toDdayIcon(item?.icon)} />}
                    label={label}
                    sub={[formatDay(milestone.date, i18n.language), repeat].filter(Boolean).join(' · ')}
                    last={i === lines.length - 1}
                    onPress={mine ? () => setEditing(item) : undefined}
                    testID={mine ? 'couple-anniversary-mine' : undefined}
                    right={(
                      <View style={styles.right}>
                        <Text style={[styles.dday, milestone.daysLeft === 0 && styles.today]}>{ddayText(milestone.daysLeft)}</Text>
                        {mine && <Ionicons name="pencil" size={18} color={CRAYON.inkSub} accessibilityLabel={t('couple.a_edit')} />}
                      </View>
                    )}
                  />
                </View>
                {/* 별은 줄 밖에 둔다 — 줄 안에 넣으면 화면 읽기가 따로 못 누른다 */}
                <Pressable
                  onPress={() => togglePin(key)}
                  style={({ pressed }) => [styles.star, pressed && styles.pressed]}
                  accessibilityRole="switch"
                  aria-checked={pinned}
                  accessibilityLabel={`${t('couple.a_pin')} ${label}`}
                  testID="couple-dday-pin"
                >
                  <Ionicons name={pinned ? 'star' : 'star-outline'} size={22} color={pinned ? CRAYON.coral : CRAYON.inkSub} />
                </Pressable>
              </View>
            );
          })}
        </CrayonBox>
      )}
      {items !== null && lines.length > 0 && <Text style={styles.hint}>{t('couple.a_pin_hint')}</Text>}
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
 * 디데이 적는 칸 — 이름(고르거나 직접 씀)·그림·날짜·반복·알림 때.
 * @param item     - 고칠 기념일. null 이면 새로 넣기
 * @param ideas    - 새로 넣을 때 눌러 채우는 이름들(그림·반복도 함께)
 * @param birthday - 상대 생일의 이름. 이 이름 그대로 저장하면 상대 생일로 넣는다
 * @param onDelete - 지우기(고칠 때만). 두 번 눌러야 불린다
 */
function AnniversaryForm({ item, ideas, birthday, busy, onSave, onDelete }: {
  item: CoupleAnniversary | null;
  ideas: readonly Idea[];
  birthday: string;
  busy: boolean;
  onSave: (input: AnniversaryInput) => void;
  onDelete?: (() => void) | undefined;
}) {
  const { t, i18n } = useTranslation();
  const [title, setTitle] = useState(item?.partnerBirthday ? birthday : item?.title ?? '');
  const [date, setDate] = useState(() => item?.date ?? formatLocalDate(new Date()));
  const [icon, setIcon] = useState<DdayIcon>(toDdayIcon(item?.icon));
  const [repeat, setRepeat] = useState<Repeat>(item?.repeatMonthly ? 'monthly' : item?.repeatYearly ? 'yearly' : 'once');
  const [remind, setRemind] = useState<readonly number[]>(item?.remindDays ?? DEFAULT_REMIND_DAYS);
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
                key={idea.title}
                onPress={() => { setTitle(idea.title.slice(0, ANNIVERSARY_TITLE_MAX)); setIcon(idea.icon); setRepeat(idea.repeat); }}
                style={({ pressed }) => [styles.idea, idea.title === title && styles.ideaOn, pressed && styles.pressed]}
                accessibilityRole="button"
                testID="couple-anniversary-idea"
              >
                <Text style={styles.ideaText}>{idea.title}</Text>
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
        <View style={styles.icons} accessibilityRole="radiogroup">
          {ICON_NAMES.map((name) => (
            <Pressable
              key={name}
              onPress={() => setIcon(name)}
              style={({ pressed }) => [styles.icon, name === icon && styles.iconOn, pressed && styles.pressed]}
              accessibilityRole="radio"
              aria-checked={name === icon}
              accessibilityLabel={t(`couple.a_icon_${name}`)}
              testID={`couple-dday-icon-${name}`}
            >
              <DdayMark icon={name} />
            </Pressable>
          ))}
        </View>
        <StartedOnPicker value={date} saving={false} onPick={setDate} allowFuture testID="couple-anniversary-date">
          <CrayonRow label={t('couple.a_date')} value={formatDay(date, i18n.language)} />
        </StartedOnPicker>
        <Text style={styles.head}>{t('couple.a_repeat')}</Text>
        <View style={styles.chips}>
          {(['once', 'monthly', 'yearly'] as const).map((r) => (
            <CrayonChip key={r} label={t(`couple.a_${r}`)} on={r === repeat} onPress={() => setRepeat(r)} testID={`couple-dday-${r}`} />
          ))}
        </View>
        <Text style={styles.head}>{t('couple.a_remind')}</Text>
        <View style={styles.chips}>
          {REMIND_CHOICES.map((n) => (
            <CrayonChip
              key={n}
              role="checkbox"
              label={n === 0 ? t('couple.a_on_day') : t('couple.a_before', { n })}
              on={remind.includes(n)}
              onPress={() => setRemind((old) => (old.includes(n) ? old.filter((d) => d !== n) : [...old, n].sort((a, b) => a - b)))}
              testID={`couple-dday-remind-${n}`}
            />
          ))}
        </View>
      </CrayonBox>
      <CrayonButton
        label={t('common.save')}
        onPress={() => onSave({
          title: name, date, icon, remindDays: remind, partnerBirthday: name === birthday,
          repeatYearly: repeat === 'yearly', repeatMonthly: repeat === 'monthly',
        })}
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
  line: { flexDirection: 'row', alignItems: 'center' },
  lineBody: { flex: 1 },
  star: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center', marginRight: -10 },
  hint: { fontSize: 13, color: CRAYON.inkSub, textAlign: 'center' },
  icons: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 8 },
  icon: { width: 48, height: 48, borderRadius: 24, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  iconOn: { borderColor: CRAYON.ink },
  head: { fontSize: 14, color: CRAYON.inkSub, marginTop: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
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
