/**
 * 편지(104) — 목록 · 쓰기 · 읽기. 홈의 편지 카드와 편지 알림에서 열린다.
 *
 *   - 목록: 열 수 있는 상대 편지 → 봉해진 편지 → 지난 편지
 *   - 쓰기: 글 + 열리는 날(지금·다음 기념일·날짜 고르기). 쓰다 나가도 앱이 켜져 있는 동안은 글이 남는다
 *   - 읽기: 상대 편지는 여는 순간 서버가 글을 준다. 내 편지는 두 번 눌러 지운다
 * 쓰기·읽기는 목록 자리에서 바뀐다(기념일 화면과 같다 — 날짜 고르기가 창이라 창 위에 창을 만들지 않는다).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, AppState, BackHandler, Platform, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { NO_WEB_OUTLINE, Text, TextInput } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonChip } from '@/components/couple/CrayonChip';
import { CrayonRow } from '@/components/couple/CrayonRow';
import { CrayonScreen } from '@/components/couple/CrayonScreen';
import { Envelope, LoveLetter } from '@/components/couple/CoupleArt';
import { NoCouple } from '@/components/couple/NoCouple';
import { PartnerTag } from '@/components/couple/PartnerTag';
import { StartedOnPicker } from '@/components/couple/home/StartedOnPicker';
import { CRAYON, CRAYON_DISPLAY_FONT, SETTINGS_CARD } from '@/constants/coupleTheme';
import { formatDay, formatLocalDate } from '@/lib/coupleDays';
import { daysToOpen, LETTER_MAX, letterState, msToNextOpen, sortLetters, type CoupleLetter } from '@/lib/coupleLetter';
import { upcomingMilestones } from '@/lib/coupleMilestones';
import { logError } from '@/lib/errorLogger';
import { milestoneLabel } from '@/lib/milestoneText';
import { recall, remember } from '@/lib/spaceCache';
import type { CoupleAnniversary } from '@/services/coupleAnniversaryService';
import { deleteLetter, LetterLimitError, listLetters, openLetter, sendLetter } from '@/services/coupleLetterService';
import type { CoupleSummary } from '@/services/coupleService';
import { useCoupleStore } from '@/stores/coupleStore';
import { useAutoMilestones } from '@/stores/milestonePrefsStore';
import { withWait } from '@/stores/waitStore';

/** 날짜 알약으로 권할 기념일 수 */
const IDEAS = 2;
/** 글 칸의 가장 작은 높이 */
const INPUT_MIN = 200;
/** setTimeout 이 받을 수 있는 가장 긴 시간(넘으면 바로 불린다) */
const TIMER_MAX = 2 ** 31 - 1;

export default function LettersScreen() {
  const couple = useCoupleStore((s) => s.couple);
  if (!couple) return <NoCouple />;
  return <Letters key={couple.spaceId} couple={couple} />;
}

function Letters({ couple }: { couple: CoupleSummary }) {
  const { t, i18n } = useTranslation();
  const { spaceId } = couple;
  const partner = couple.partner ? (couple.partner.nickname || t('couple.q_partner_default')) : null;
  const [letters, setLetters] = useState<CoupleLetter[] | null>(() => recall('letters', spaceId) ?? null);
  /** 화면이 아는 지금 — 봉해진 편지가 열리는 순간에 다시 맞춘다 */
  const [now, setNow] = useState(() => new Date());
  const [writing, setWriting] = useState(false);
  const [reading, setReading] = useState<CoupleLetter | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    setNow(new Date());
    try {
      const list = await listLetters(spaceId);
      remember('letters', spaceId, list);
      setLetters(list);
      setNotice(null);
    } catch {
      setLetters((old) => old ?? []);
      setNotice(t('couple.err_unknown'));
    }
  }, [spaceId, t]);
  // 들어올 때 · 보다가 앱이 앞으로 올 때
  useFocusEffect(useCallback(() => {
    void load();
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void load(); });
    return () => sub.remove();
  }, [load]));

  // 0시를 기다리는 사람 앞에서 저절로 열린다
  useEffect(() => {
    const ms = msToNextOpen(letters ?? [], now);
    if (ms === null) return undefined;
    const timer = setTimeout(() => setNow(new Date()), Math.min(ms, TIMER_MAX));
    return () => clearTimeout(timer);
  }, [letters, now]);

  const inside = writing || reading !== null;
  const backToList = useCallback(() => { setWriting(false); setReading(null); setNotice(null); }, []);
  // Android 뒤로 단추 — 쓰기·읽기에서는 목록으로
  useFocusEffect(useCallback(() => {
    if (!inside) return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { backToList(); return true; });
    return () => sub.remove();
  }, [inside, backToList]));

  /** 보내기·열기·지우기 공통 — 실패하면 한 줄로 알린다 */
  const run = (work: () => Promise<void>): Promise<void> => withWait(async () => {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      await work();
    } catch (error) {
      if (error instanceof LetterLimitError) {
        setNotice(t('couple.let_limit'));
      } else {
        void logError({ context: 'couple.letter', error });
        setNotice(t('couple.err_unknown'));
      }
    } finally {
      setBusy(false);
    }
  });

  const open = (letter: CoupleLetter) => {
    if (letter.body !== null) { setNotice(null); setReading(letter); return; }
    void run(async () => {
      const body = await openLetter(letter.id);
      if (body !== null) setReading({ ...letter, body });
      // 읽음 표시를 맞춘다. 그사이 지워진 편지는 목록에서 사라진다
      await load();
      // 휴대폰 시계가 서버보다 빠르면 아직 못 연다 — 눌렀는데 아무 일도 없어 보이지 않게
      if (body === null) setNotice(t('couple.err_unknown'));
    });
  };
  const send = (body: string, openOn: string) => run(async () => {
    await sendLetter(spaceId, body, openOn);
    remember('letterDraft', spaceId, '');
    setWriting(false);
    await load();
  });
  const remove = (letter: CoupleLetter) => run(async () => {
    await deleteLetter(letter.id);
    setReading(null);
    await load();
  });

  const nameOf = (letter: CoupleLetter) => (letter.mine
    ? t('couple.let_mine')
    : t('couple.let_from', { name: partner ?? t('couple.q_partner_default') }));

  if (writing) {
    return (
      <CrayonScreen title={t('couple.let_write')} onBack={backToList} testID="couple-letter-write">
        <PartnerTag />
        <LetterForm couple={couple} busy={busy} onSend={(body, openOn) => { void send(body, openOn); }} />
        {notice && <Text style={styles.notice}>{notice}</Text>}
        {!partner && <Text style={styles.hint}>{t('couple.let_solo')}</Text>}
      </CrayonScreen>
    );
  }

  if (reading) {
    return (
      <CrayonScreen title={nameOf(reading)} onBack={backToList} testID="couple-letter-read">
        <CrayonBox seed={73} fill={CRAYON.envelope} style={styles.paper}>
          <Text style={styles.date}>{formatDay(reading.openOn, i18n.language)}</Text>
          <Text style={styles.letter} selectable testID="couple-letter-body">{reading.body}</Text>
        </CrayonBox>
        {notice && <Text style={styles.notice}>{notice}</Text>}
        {reading.mine && <DeleteButton busy={busy} onDelete={() => { void remove(reading); }} />}
      </CrayonScreen>
    );
  }

  const list = sortLetters(letters ?? [], now);
  return (
    <CrayonScreen title={t('couple.let_title')} testID="couple-letters">
      <PartnerTag />
      {letters === null && <ActivityIndicator color={CRAYON.coral} />}
      {letters !== null && list.length === 0 && (
        <View style={styles.empty}>
          <LoveLetter width={128} />
          <Text style={styles.hint}>{partner ? t('couple.let_home_sub') : t('couple.let_solo')}</Text>
        </View>
      )}
      {list.length > 0 && (
        <CrayonBox seed={71} style={SETTINGS_CARD}>
          {list.map((letter, i) => {
            const state = letterState(letter, now);
            const ready = state === 'ready' && !letter.mine;
            return (
              <CrayonRow
                key={letter.id}
                icon={state === 'sealed' ? <Envelope width={40} locked /> : ready ? <LoveLetter width={40} /> : <Envelope width={40} />}
                label={nameOf(letter)}
                sub={ready ? t('couple.let_ready')
                  : state === 'sealed' ? t('couple.let_opens', { date: formatDay(letter.openOn, i18n.language) })
                    : formatDay(letter.openOn, i18n.language)}
                // 봉해진 상대 편지는 누를 것이 없다
                onPress={letter.mine || state !== 'sealed' ? () => open(letter) : undefined}
                disabled={busy}
                right={state === 'sealed' ? <Text style={styles.dday}>{`D-${daysToOpen(letter.openOn, now)}`}</Text>
                  : letter.mine && state === 'read' ? <Text style={styles.read}>{t('couple.let_read')}</Text> : undefined}
                last={i === list.length - 1}
                testID={`couple-letter-${letter.mine ? 'mine' : 'theirs'}-${state}`}
              />
            );
          })}
        </CrayonBox>
      )}
      {notice && <Text style={styles.notice}>{notice}</Text>}
      <CrayonButton label={t('couple.let_write')} onPress={() => { setNotice(null); setWriting(true); }} testID="couple-letter-new" />
    </CrayonScreen>
  );
}

/** 쓰는 칸 — 글 · 열리는 날 · 보내기 */
function LetterForm({ couple, busy, onSend }: { couple: CoupleSummary; busy: boolean; onSend: (body: string, openOn: string) => void }) {
  const { t, i18n } = useTranslation();
  const { spaceId, startedOn } = couple;
  const auto = useAutoMilestones(spaceId);
  const [body, setBody] = useState(() => recall<string>('letterDraft', spaceId) ?? '');
  /**
   * 실제 글 높이 — 웹·iPhone 은 이 값으로 칸을 직접 늘린다(Android 는 저절로 맞는다).
   * 웹은 아예 안 늘어난다. iPhone 은 손글씨 글꼴의 줄 사이 여백을 빼고 칸 높이를 재서, 저절로 늘어난 칸으로는 마지막 줄이 안 보인다.
   * iPhone 은 글이 바뀔 때만 높이를 알려 주므로, 쓰던 글을 다시 열 때 쓰게 글과 함께 기억한다.
   */
  const [textHeight, setTextHeight] = useState(() => (body && recall<number>('letterDraftHeight', spaceId)) || 0);
  const today = formatLocalDate(new Date());

  /** 다가오는 기념일 — 오늘인 것은 «지금 바로»와 같아서 뺀다 */
  const ideas = useMemo(
    () => upcomingMilestones(startedOn, recall<CoupleAnniversary[]>('anniversaries', spaceId) ?? [], new Date(), auto)
      .filter((m) => m.daysLeft > 0)
      .slice(0, IDEAS),
    [startedOn, spaceId, auto],
  );
  const [picked, setPicked] = useState<string | null>(() => ideas[0]?.date ?? null);
  // 고르지 않았거나 쓰는 사이 지난 날이 되면 «지금 바로»
  const openOn = picked && picked > today ? picked : today;
  const write = (value: string) => { setBody(value); remember('letterDraft', spaceId, value); };
  const fit = (height: number) => { setTextHeight(Math.ceil(height)); remember('letterDraftHeight', spaceId, Math.ceil(height)); };

  return (
    <>
      <CrayonBox seed={72} fill={CRAYON.envelope} style={styles.paper}>
        <TextInput
          value={body}
          onChangeText={write}
          placeholder={t('couple.let_ph')}
          placeholderTextColor={CRAYON.inkSub}
          multiline
          // iPhone 은 켜 둬야 실제 글 높이를 알려 준다(칸이 글만큼 커져 칸 안에서 밀리지는 않는다)
          scrollEnabled={Platform.OS === 'ios'}
          maxLength={LETTER_MAX}
          onContentSizeChange={Platform.OS === 'android' ? undefined : (e) => fit(e.nativeEvent.contentSize.height)}
          // 종이 테두리가 이미 칸을 보여 준다
          style={[styles.input, NO_WEB_OUTLINE, textHeight > INPUT_MIN && { minHeight: textHeight }]}
          testID="couple-letter-input"
        />
      </CrayonBox>
      <View style={styles.chips}>
        <CrayonChip label={t('couple.let_now')} on={openOn === today} onPress={() => setPicked(null)} testID="couple-letter-now" />
        {ideas.map((m) => (
          <CrayonChip key={`${m.kind}-${m.date}`} label={milestoneLabel(m, t)} on={openOn === m.date} onPress={() => setPicked(m.date)} testID="couple-letter-idea" />
        ))}
      </View>
      <CrayonBox seed={74} style={SETTINGS_CARD}>
        <StartedOnPicker value={openOn} saving={busy} onPick={setPicked} allowFuture testID="couple-letter-date">
          <CrayonRow label={t('couple.let_when')} value={formatDay(openOn, i18n.language)} last />
        </StartedOnPicker>
      </CrayonBox>
      <CrayonButton
        label={t('couple.let_send')}
        onPress={() => onSend(body.trim(), openOn)}
        disabled={!body.trim()}
        loading={busy}
        testID="couple-letter-send"
      />
    </>
  );
}

/** 지우기 — 사진·기념일처럼 두 번 누른다 */
function DeleteButton({ busy, onDelete }: { busy: boolean; onDelete: () => void }) {
  const { t } = useTranslation();
  const [asking, setAsking] = useState(false);
  return (
    <CrayonButton
      label={asking ? t('couple.p_delete_confirm') : t('couple.p_delete')}
      variant="danger"
      onPress={() => { if (asking) onDelete(); else setAsking(true); }}
      disabled={busy}
      testID="couple-letter-delete"
    />
  );
}

const styles = StyleSheet.create({
  notice: { fontSize: 13, color: CRAYON.danger, textAlign: 'center' },
  hint: { fontSize: 14, color: CRAYON.inkSub, textAlign: 'center' },
  empty: { alignItems: 'center', gap: 16, paddingVertical: 36 },
  dday: { flexShrink: 0, fontSize: 16, fontWeight: '700', color: CRAYON.ink },
  read: { flexShrink: 0, fontSize: 13, color: CRAYON.inkSub },
  paper: { paddingHorizontal: 20, paddingVertical: 18, gap: 10 },
  date: { fontSize: 13, color: CRAYON.inkSub },
  // 손글씨 글꼴 — 편지답게
  letter: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 21, lineHeight: 32, color: CRAYON.ink },
  input: { minHeight: INPUT_MIN, padding: 0, textAlignVertical: 'top', fontFamily: CRAYON_DISPLAY_FONT, fontSize: 21, lineHeight: 32, color: CRAYON.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
