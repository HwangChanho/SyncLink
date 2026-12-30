/**
 * 오늘의 질문 탭(2.0 단계 D · 시안 mock-simple2 «오늘의 질문»).
 *
 * 규칙(LEAD 12-20·12-21): 둘 다 답해야 서로의 답이 열리고, 새 질문은 둘 다 답한 다음 날 0시(기기 시간)에 온다.
 * 보여 주는 모습 4가지(lib/coupleQuestionDay):
 *   answer  — 질문 + 내 답 쓰기(상대가 먼저 답했으면 봉투에 1)
 *   waiting — 질문 + 내 답 + 잠긴 봉투(상대 자리) + 콕 찌르기(혼자면 «부르기»)
 *   opened  — 질문 + 내 답 + 상대 답(봉투가 열리며 햅틱 한 번) + «내일 새 질문»
 *   none    — 봉투 그림 + «질문을 준비하고 있어요»
 * 다시 읽는 때: 탭에 들어올 때 · 앱이 앞으로 올 때(자정 넘김 포함) · 답이 바뀌었다는 실시간 신호.
 * 화면 원칙: 제목 한 줄 · 카드 셋 이하 · 주 버튼 하나.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Keyboard, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import Animated, { FadeInDown } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { FreeBannerAd } from '@/components/ads/FreeBannerAd';
import { Text, TextInput } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { Envelope, Seat } from '@/components/couple/CoupleArt';
import { CRAYON, CRAYON_DISPLAY_FONT, SETTINGS_CARD } from '@/constants/coupleTheme';
import { questionFontFor } from '@/constants/fonts';
import { pickQuestionView, type CoupleQuestionState, type QuestionView } from '@/lib/coupleQuestionDay';
import { toQuestionLocale } from '@/lib/coupleQuestionText';
import { recall, remember } from '@/lib/spaceCache';
import type { SupportedLocale } from '@/lib/i18n';
import {
  CoupleNudgeError, getAnswers, getQuestion, getQuestionState, nudgePartner, saveAnswer, subscribeToAnswers,
  type CoupleAnswerPair, type CoupleQuestion,
} from '@/services/coupleQuestionService';
import { useAndroidKeyboardInset } from '@/hooks/useAndroidKeyboardInset';
import { useCoupleCall } from '@/hooks/useCoupleCall';
import { useCoupleStore } from '@/stores/coupleStore';
import { useWidgetCoupleStore } from '@/stores/widgetCoupleStore';
import { BalanceGame } from '@/components/couple/BalanceGame';
import { CrayonRow } from '@/components/couple/CrayonRow';
import { CardsArt } from '@/components/couple/play/PlayArt';
import { PartnerTag } from '@/components/couple/PartnerTag';
import { CoupleRetry } from '@/components/couple/CoupleRetry';
import { QuestionDemo } from '@/components/couple/demo/QuestionDemo';
import { useAuthStore } from '@/stores/authStore';

/** 답 글자 수 상한(DB check 와 같다) */
const ANSWER_MAX = 2000;

/** 빈 답 둘 */
const NO_ANSWERS: CoupleAnswerPair = { mine: null, partner: null };

/** 이 공간에서 마지막으로 읽은 질문 화면(상대를 다시 골랐을 때 먼저 보인다) */
interface SeenQuestion {
  locale: SupportedLocale;
  state: CoupleQuestionState;
  question: CoupleQuestion | null;
  answers: CoupleAnswerPair;
}

/**
 * 탭 입구 — 둘러보기(로그인 안 함)는 예시 화면, 커플을 못 읽었으면(오프라인 등) «다시 시도», 아니면 실제 화면.
 * (전에는 커플이 없으면 불러오기를 건너뛰어 스피너가 멈추지 않았다 — 12-21 확인)
 */
export default function QuestionScreenEntry() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const spaceId = useCoupleStore((s) => s.couple?.spaceId);
  if (!isAuthenticated) return <QuestionDemo />;
  if (!spaceId) return <CoupleRetry />;
  return <QuestionScreen key={spaceId} />;
}

function QuestionScreen() {
  const { t, i18n } = useTranslation();
  const keyboard = useAndroidKeyboardInset(true); // 자판이 뜨면 탭바가 숨어 화면 맨 아래까지 닿는다
  const couple = useCoupleStore((s) => s.couple);
  const spaceId = couple?.spaceId ?? null;
  const hasPartner = couple?.partner != null;
  const partnerName = couple?.partner?.nickname || t('couple.q_partner_default');
  const call = useCoupleCall();
  const locale = toQuestionLocale(i18n.language);

  // 전에 읽은 것이 지금도 같은 질문일 때만 먼저 보인다(날이 바뀌었거나 언어를 바꿨으면 새로 읽는다)
  const [seen] = useState(() => {
    const old = recall<SeenQuestion>('question', spaceId);
    if (!old || old.locale !== locale) return null;
    const oldView = pickQuestionView(old.state);
    return (oldView.kind === 'none' ? null : oldView.questionId) === (old.question?.id ?? null) ? { ...old, view: oldView } : null;
  });
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>(seen ? 'ready' : 'loading');
  const [qState, setQState] = useState<CoupleQuestionState | null>(seen?.state ?? null);
  const [view, setView] = useState<QuestionView>(seen?.view ?? { kind: 'none' });
  const [question, setQuestion] = useState<CoupleQuestion | null>(seen?.question ?? null);
  const [answers, setAnswers] = useState<CoupleAnswerPair>(seen?.answers ?? NO_ANSWERS);
  const [draft, setDraft] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState<'send' | 'nudge' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [spicyShown, setSpicyShown] = useState(false);
  // 직전 모습 — «기다림 → 열림»으로 바뀌는 순간에만 햅틱을 낸다
  const prevKind = useRef<QuestionView['kind'] | null>(seen?.view.kind ?? null);

  /** 상태 → 오늘 모습 → (질문이 있으면) 본문·답을 읽는다 */
  const load = useCallback(async () => {
    if (!spaceId) return;
    try {
      const state = await getQuestionState(spaceId);
      const next = pickQuestionView(state);
      let q: CoupleQuestion | null = null;
      let a: CoupleAnswerPair = NO_ANSWERS;
      if (next.kind !== 'none') {
        [q, a] = await Promise.all([getQuestion(next.questionId, locale), getAnswers(spaceId, next.questionId)]);
      }
      if (prevKind.current === 'waiting' && next.kind === 'opened' && Platform.OS !== 'web') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      }
      prevKind.current = next.kind;
      setQState(state);
      useWidgetCoupleStore.getState().setQuestion(spaceId, state); // 홈 화면 위젯도 같은 상태로
      setView(next);
      setQuestion(q);
      setAnswers(a);
      remember<SeenQuestion>('question', spaceId, { locale, state, question: q, answers: a });
      setPhase('ready');
    } catch {
      setPhase('error');
    }
  }, [spaceId, locale]);

  // 탭에 들어올 때마다
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  // 답이 바뀌었다는 실시간 신호(상대가 답한 순간 봉투가 열린다)
  useEffect(() => (spaceId ? subscribeToAnswers(spaceId, () => { void load(); }) : undefined), [spaceId, load]);

  // 앱이 앞으로 올 때(자정이 지났으면 새 질문)
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void load(); });
    return () => sub.remove();
  }, [load]);

  /** 답 보내기(처음 쓰기·고치기 공용) */
  const handleSend = useCallback(async () => {
    if (!spaceId || view.kind === 'none' || draft.trim().length === 0) return;
    setBusy('send');
    setNotice(null);
    try {
      await saveAnswer(spaceId, view.questionId, draft);
      setEditing(false);
      setDraft('');
      Keyboard.dismiss();
      await load();
    } catch {
      setNotice(t('couple.err_unknown'));
    } finally {
      setBusy(null);
    }
  }, [spaceId, view, draft, load, t]);

  /** 콕 찌르기 — 결과를 한 줄로 알린다 */
  const handleNudge = useCallback(async () => {
    if (!spaceId) return;
    setBusy('nudge');
    setNotice(null);
    try {
      await nudgePartner(spaceId);
      setNotice(t('couple.q_nudged'));
      await load();
    } catch (e) {
      const code = e instanceof CoupleNudgeError ? e.code : 'unknown';
      setNotice(
        code === 'limit' ? t('couple.q_nudge_limit')
          : code === 'too_soon' ? t('couple.q_nudge_soon')
            : t('couple.err_unknown'),
      );
    } finally {
      setBusy(null);
    }
  }, [spaceId, load, t]);

  /** 고치기 시작 — 지금 답을 입력 칸에 */
  const startEdit = useCallback(() => {
    setDraft(answers.mine?.body ?? '');
    setEditing(true);
  }, [answers.mine]);

  // 입력 칸을 보이는 때: 아직 안 답함 · 고치는 중(기다리는 동안만 고칠 수 있다)
  const writing = view.kind === 'answer' || (editing && view.kind === 'waiting');
  const questionFont = question ? questionFontFor(question.bodyLocale, question.body) : undefined;

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <ScrollView
        style={{ marginBottom: keyboard }}
        contentContainerStyle={styles.column}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View style={styles.titleRow}>
            <Text style={styles.title} accessibilityRole="header">{t('couple.q_title')}</Text>
            {question && <Text style={styles.number}>#{question.id}</Text>}
          </View>
          {/* 둘 다 답한 질문이 생기면 — 지난 답 모아 보기 */}
          {(qState?.doneCount ?? 0) > 0 && (
            <Pressable
              onPress={() => router.push('/couple/answers')}
              hitSlop={12}
              style={({ pressed }) => [styles.past, pressed && styles.pressed]}
              accessibilityRole="button"
              testID="couple-question-past"
            >
              <Text style={styles.pastText}>{t('couple.q_past')}</Text>
              <Ionicons name="chevron-forward" size={16} color={CRAYON.inkSub} />
            </Pressable>
          )}
        </View>
        <PartnerTag />

        {phase === 'loading' && <ActivityIndicator color={CRAYON.coral} style={styles.loader} />}

        {phase === 'error' && (
          <View style={styles.center}>
            <Text style={styles.subText}>{t('couple.err_unknown')}</Text>
            <View style={styles.retry}>
              <CrayonButton label={t('common.retry')} variant="secondary" onPress={() => { setPhase('loading'); void load(); }} />
            </View>
          </View>
        )}

        {phase === 'ready' && view.kind === 'none' && (
          <View style={styles.center} testID="couple-question-none">
            <Envelope width={96} />
            <Text style={styles.subText}>{t('couple.q_none')}</Text>
          </View>
        )}

        {phase === 'ready' && question && view.kind !== 'none' && (
          <>
            {/* 질문 */}
            <CrayonBox seed={21} style={styles.questionCard} testID="couple-question-card">
              <Text style={[styles.questionText, questionFont ? { fontFamily: questionFont } : null]}>{question.body}</Text>
            </CrayonBox>

            {/* 내 답 — 쓰기 또는 보기 */}
            {writing ? (
              <CrayonBox seed={22} style={styles.answerCard}>
                <TextInput
                  value={draft}
                  onChangeText={setDraft}
                  placeholder={t('couple.q_placeholder')}
                  placeholderTextColor={CRAYON.inkSub}
                  multiline
                  maxLength={ANSWER_MAX}
                  style={styles.input}
                  testID="couple-answer-input"
                />
                <CrayonButton
                  label={t('couple.q_send')}
                  onPress={handleSend}
                  loading={busy === 'send'}
                  disabled={busy !== null || draft.trim().length === 0}
                  testID="couple-answer-send"
                />
              </CrayonBox>
            ) : answers.mine && (
              <CrayonBox seed={22} style={styles.answerCard} testID="couple-answer-mine">
                <View style={styles.answerHead}>
                  <Text style={styles.who}>{t('couple.me')}</Text>
                  {view.kind === 'waiting' && (
                    <Pressable onPress={startEdit} hitSlop={10} accessibilityRole="button" testID="couple-answer-edit">
                      <Text style={styles.subLink}>{t('couple.q_edit')}</Text>
                    </Pressable>
                  )}
                </View>
                <Text style={styles.answerText}>{answers.mine.body}</Text>
              </CrayonBox>
            )}

            {/* 상대 — 먼저 답했음 표시 · 잠긴 봉투 · 열린 답 */}
            {view.kind === 'answer' && view.partnerAnswered && (
              <View style={styles.partnerHint} testID="couple-partner-answered">
                <Envelope width={44} badge={1} />
                <Text style={styles.subText}>{t('couple.q_partner_answered', { name: partnerName })}</Text>
              </View>
            )}

            {view.kind === 'waiting' && (
              <CrayonBox seed={23} style={styles.lockCard} testID="couple-partner-locked">
                <View style={styles.lockRow}>
                  <Envelope width={72} locked />
                  {hasPartner
                    ? <Seat label={partnerName} color={CRAYON.sky} size={56} />
                    : <Seat label="?" empty size={56} />}
                </View>
                <Text style={styles.subText}>{t('couple.q_lock_hint')}</Text>
                <View style={styles.lockAction}>
                  {!hasPartner ? (
                    <CrayonButton label={t('couple.call')} variant="secondary" onPress={() => { void call(); }} testID="couple-question-call" />
                  ) : qState?.nudgeBlock == null ? (
                    <CrayonButton
                      label={t('couple.q_nudge')}
                      variant="secondary"
                      onPress={handleNudge}
                      loading={busy === 'nudge'}
                      disabled={busy !== null}
                      testID="couple-nudge"
                    />
                  ) : qState.nudgeBlock === 'limit' ? (
                    <Text style={styles.subText}>{t('couple.q_nudge_limit')}</Text>
                  ) : qState.nudgeBlock === 'too_soon' ? (
                    <Text style={styles.subText}>{t('couple.q_nudge_soon')}</Text>
                  ) : null}
                </View>
              </CrayonBox>
            )}

            {view.kind === 'opened' && answers.partner && (
              <Animated.View entering={FadeInDown.duration(420)}>
                <CrayonBox seed={24} style={styles.answerCard} testID="couple-answer-partner">
                  <Text style={styles.who}>{partnerName}</Text>
                  <Text style={styles.answerText}>{answers.partner.body}</Text>
                </CrayonBox>
                <Text style={[styles.subText, styles.tomorrow]}>{t('couple.q_tomorrow')}</Text>
              </Animated.View>
            )}

            {notice && <Text style={[styles.subText, styles.notice]}>{notice}</Text>}
          </>
        )}

        {/* 둘 중 하나 — 글을 쓰지 않아도 되는 한 번 누르기(상대가 있을 때만) */}
        {phase === 'ready' && spaceId && hasPartner && <BalanceGame spaceId={spaceId} partnerName={partnerName} onSpicyShown={setSpicyShown} />}

        {/* 같이 놀기 — 만났을 때 휴대폰 하나로 */}
        {phase === 'ready' && (
          <CrayonBox seed={25} style={SETTINGS_CARD}>
            <CrayonRow icon={<CardsArt />} label={t('couple.pl_title')} sub={t('couple.pl_entry_sub')} onPress={() => router.push('/couple/play')} last testID="couple-question-play" />
          </CrayonBox>
        )}
      </ScrollView>
      {/* 자판이 떠 있으면(Android) 자판 높이만큼 비운 자리와 겹치므로 숨긴다. 매운맛 문제 옆에도 광고를 두지 않는다(광고 정책) */}
      {keyboard === 0 && !spicyShown && <FreeBannerAd style={styles.ad} />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CRAYON.paper },
  ad: { alignItems: 'center' },
  // 폭 480 기둥 — 넓은 화면에서도 휴대폰처럼 한 줄(연결 화면과 같다)
  column: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 20, paddingBottom: 32, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', paddingTop: 12 },
  title: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 32, color: CRAYON.ink },
  // 영어처럼 제목이 길면 제목 쪽이 줄고 «지난 답»은 한 줄을 지킨다
  titleRow: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: 8 },
  number: { fontSize: 14, color: CRAYON.inkSub },
  past: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  pastText: { fontSize: 15, color: CRAYON.inkSub },
  pressed: { opacity: 0.6 },
  loader: { marginTop: 48 },
  center: { alignItems: 'center', gap: 14, marginTop: 56 },
  retry: { width: 200 },
  questionCard: { paddingVertical: 24, paddingHorizontal: 20 },
  questionText: { fontSize: 28, lineHeight: 38, color: CRAYON.ink },
  answerCard: { padding: 18, gap: 10 },
  answerHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  who: { fontSize: 13, color: CRAYON.inkSub },
  answerText: { fontSize: 16, lineHeight: 24, color: CRAYON.ink },
  input: { minHeight: 110, fontSize: 16, lineHeight: 24, color: CRAYON.ink, textAlignVertical: 'top' },
  partnerHint: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 4 },
  lockCard: { paddingVertical: 22, paddingHorizontal: 18, alignItems: 'center', gap: 12 },
  lockRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  // 버튼이 글자 폭만큼 줄지 않게 카드 폭의 3/4 로(시안 «콕 찌르기» 크기)
  lockAction: { width: '75%', alignSelf: 'center', minHeight: 24 },
  subText: { fontSize: 14, color: CRAYON.inkSub, textAlign: 'center' },
  subLink: { fontSize: 13, color: CRAYON.inkSub },
  tomorrow: { marginTop: 12 },
  notice: { marginTop: 2 },
});
