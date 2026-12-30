/**
 * 커플 시작 — 사귄 날 + 부르기를 한 화면에(2.0 단계 C · LEAD 12-20 «연결 흐름 2화면» · 시안 mock-simple ①).
 *
 * URL: /couple/start — 로그인했는데 커플이 없으면 탭 레이아웃(useCoupleGate)이 여기로 보낸다.
 *
 * 흐름:
 *   1. 사귄 날 고르기(앱 = DateTimeModal 날짜만 · 웹 = 브라우저 date 입력). «날짜는 나중에»로 비울 수 있다.
 *      그 아래 «상대 생일»도 미리 넣을 수 있다(안 넣어도 된다). 연결되면 함께 옮겨진다.
 *   2. «부르기» → 커플 공간을 만들고(이미 있으면 그대로) → 폰 공유 창(카톡 포함, LEAD 12-20 «공유 창 + 부르기»)
 *      → 공유 창을 닫으면 홈으로.
 *   3. «나중에» → 부르지 않고 공간만 만들어 홈으로(홈에서 다시 부를 수 있다 — 단계 D).
 *   4. «초대 코드가 있어요» → 코드 입력(iPhone 에서 초대 링크를 복사해 두었으면 채워져 있다) → 수락 화면.
 * 화면 원칙: 제목 한 줄 · 큰 그림(두 자리) · 주 버튼 하나.
 */
import { useCallback, useEffect, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text, TextInput } from '@/components/common/AppText';
import { DateTimeModal } from '@/components/common/DateTimeModal';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonRow } from '@/components/couple/CrayonRow';
import { CrayonSheet } from '@/components/couple/CrayonSheet';
import { StartedOnPicker } from '@/components/couple/home/StartedOnPicker';
import { SeatPair } from '@/components/couple/CoupleArt';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { daysTogether, formatDay, formatLocalDate, parseLocalDate } from '@/lib/coupleDays';
import { useSheetFocus } from '@/hooks/useSheetFocus';
import { useCoupleCall } from '@/hooks/useCoupleCall';
import { normalizeInviteCode, readClipboardInvite } from '@/lib/coupleInvite';
import { listCoupleAnniversaries, myPartnerBirthday, setPartnerBirthday } from '@/services/coupleAnniversaryService';
import * as coupleService from '@/services/coupleService';
import { trackFunnel } from '@/services/funnelService';
import { useCoupleStore } from '@/stores/coupleStore';
import { withWait } from '@/stores/waitStore';

export default function CoupleStartScreen() {
  useEffect(() => { void trackFunnel('couple_start_view'); }, []);
  const { t, i18n } = useTranslation();
  const call = useCoupleCall();
  const existing = useCoupleStore((s) => s.couple);
  const setCouple = useCoupleStore((s) => s.setCouple);

  // 사귄 날 — 이미 커플이 있으면(혼자 기다리는 중) 그 날짜로 시작
  const [startedOn, setStartedOn] = useState<string | null>(existing?.startedOn ?? null);
  /** 상대 생일 — 이미 넣어 두었으면 그 날짜로 시작(그새 고른 값은 덮지 않는다) */
  const [birthday, setBirthday] = useState<string | null>(null);
  const existingId = existing?.spaceId;
  useEffect(() => {
    if (!existingId) return;
    listCoupleAnniversaries(existingId)
      .then((list) => setBirthday((picked) => picked ?? myPartnerBirthday(list)?.date ?? null))
      .catch(() => undefined);
  }, [existingId]);
  const birthdayLabel = t('couple.a_birthday', { name: t('couple.q_partner_default') });
  const [pickerOpen, setPickerOpen] = useState(false);
  const [busy, setBusy] = useState<'call' | 'later' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [codeOpen, setCodeOpen] = useState(false);
  const [codeValue, setCodeValue] = useState('');

  const today = new Date();
  const count = startedOn ? daysTogether(startedOn, today) : null;

  /**
   * 커플 공간을 만들거나(없으면) 날짜를 맞추고(있으면) 상대 생일을 넣는다. 실패하면 화면에 한 줄로 알린다.
   * @returns 커플 요약, 실패하면 null
   */
  const ensureCouple = useCallback(() => withWait(async () => {
    try {
      const couple = await coupleService.startCouple({ name: t('couple.space_default_name'), startedOn });
      setCouple(couple);
      if (birthday) await setPartnerBirthday(couple.spaceId, birthday);
      return couple;
    } catch {
      setError(t('couple.err_unknown'));
      return null;
    }
  }), [startedOn, birthday, setCouple, t]);

  /** 부르기 — 공간 준비 → 공유 창 → 홈 */
  const handleCall = useCallback(async () => {
    setError(null);
    setBusy('call');
    const couple = await ensureCouple();
    if (!couple) { setBusy(null); return; }
    const called = await call();
    setBusy(null);
    if (called) router.dismissTo('/(tabs)');
  }, [ensureCouple, call]);

  /** 나중에 — 공간만 준비하고 홈으로 */
  const handleLater = useCallback(async () => {
    setError(null);
    setBusy('later');
    const couple = await ensureCouple();
    setBusy(null);
    if (couple) router.dismissTo('/(tabs)');
  }, [ensureCouple]);

  /** 초대 코드가 있어요 — 복사해 둔 초대 링크가 있으면 코드를 채워 연다(지난 초대일 수 있어 바로 넘어가지 않는다) */
  const handleHaveCode = useCallback(async () => {
    const copied = await readClipboardInvite().catch(() => null);
    if (copied) setCodeValue(copied);
    setCodeOpen(true);
  }, []);

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom', 'left', 'right']}>
      {/* 폭 480 기둥 — 넓은 화면(웹·iPad)에서도 휴대폰처럼 가운데 한 줄 */}
      <View style={styles.column}>
        <View style={styles.topRow}>
          <Pressable onPress={handleLater} disabled={busy !== null} hitSlop={12} accessibilityRole="button" testID="couple-start-later">
            <Text style={styles.subLink}>{t('couple.later')}</Text>
          </Pressable>
        </View>

        {/* 제목·날짜·두 자리 — 남는 높이의 가운데(화면 길이와 상관없이 균형) */}
        <View style={styles.main}>
          <Text style={styles.title} accessibilityRole="header">{t('couple.start_title')}</Text>

          {/* 사귄 날 — 상자 전체가 누르는 곳 */}
          {Platform.OS === 'web' ? (
            <CrayonBox seed={11} style={styles.dateCard}>
              <input
                type="date"
                aria-label={t('couple.date_pick')}
                max={formatLocalDate(today)}
                value={startedOn ?? ''}
                onChange={(e) => setStartedOn((e.target as HTMLInputElement).value || null)}
                style={{ fontFamily: CRAYON_DISPLAY_FONT, fontSize: 30, border: 'none', background: 'transparent', color: CRAYON.ink, textAlign: 'center' }}
              />
              {count != null && <Text style={styles.count}>{t('couple.day_count', { count })}</Text>}
            </CrayonBox>
          ) : (
            <Pressable onPress={() => setPickerOpen(true)} accessibilityRole="button" accessibilityLabel={t('couple.date_pick')} testID="couple-start-date">
              <CrayonBox seed={11} style={styles.dateCard}>
                <Text style={styles.date}>{startedOn ? formatDay(startedOn, i18n.language) : t('couple.date_pick')}</Text>
                {count != null && <Text style={styles.count}>{t('couple.day_count', { count })}</Text>}
              </CrayonBox>
            </Pressable>
          )}
          {startedOn && (
            <Pressable onPress={() => setStartedOn(null)} hitSlop={10} style={styles.centerLink} accessibilityRole="button">
              <Text style={styles.subLink}>{t('couple.date_later')}</Text>
            </Pressable>
          )}

          {/* 상대 생일 — 안 넣어도 된다 */}
          <CrayonBox seed={12} style={styles.birthday}>
            <StartedOnPicker value={birthday} saving={busy !== null} onPick={setBirthday} allowFuture label={birthdayLabel} testID="couple-start-birthday">
              <CrayonRow label={birthdayLabel} value={birthday ? formatDay(birthday, i18n.language) : t('couple.my_set')} last />
            </StartedOnPicker>
          </CrayonBox>

          {/* 두 자리 — 나(버터) · 아직 빈 자리(코랄 점선) */}
          <View style={styles.pair}>
            <SeatPair left={{ label: t('couple.me'), color: CRAYON.butter }} right={{ label: '?', empty: true }} />
          </View>
        </View>

        {error && <Text style={styles.error}>{error}</Text>}
        <CrayonButton label={t('couple.call')} onPress={handleCall} loading={busy === 'call'} disabled={busy !== null} testID="couple-start-call" />
        <Pressable onPress={() => { void handleHaveCode(); }} hitSlop={10} style={styles.centerLink} accessibilityRole="button" testID="couple-start-have-code">
          <Text style={styles.subLink}>{t('couple.have_code')}</Text>
        </Pressable>

        {Platform.OS !== 'web' && (
          <DateTimeModal
            visible={pickerOpen}
            initialValue={startedOn ? parseLocalDate(startedOn) ?? today : today}
            allDay
            onCancel={() => setPickerOpen(false)}
            onConfirm={(d) => {
              setPickerOpen(false);
              // 미래 날짜는 받지 않는다(오늘로 맞춘다)
              setStartedOn(formatLocalDate(d > today ? today : d));
            }}
          />
        )}
        <CodeEntrySheet visible={codeOpen} value={codeValue} onChange={setCodeValue} onClose={() => setCodeOpen(false)} />
      </View>
    </SafeAreaView>
  );
}

/**
 * 초대 코드 입력 — 초대가 저절로 이어지지 않은 사람(링크 없이 설치·붙여넣기 거절)이 받은 코드를 넣는 곳.
 * 형식이 맞으면 수락 화면으로 간다(검사는 수락 화면·서버가 한다).
 */
function CodeEntrySheet({ visible, value, onChange, onClose }: { visible: boolean; value: string; onChange: (value: string) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const focus = useSheetFocus();
  const code = normalizeInviteCode(value);
  const open = () => {
    if (!code) return;
    onClose();
    onChange('');
    router.push(`/couple/accept/${code}`);
  };

  return (
    <CrayonSheet visible={visible} onClose={onClose} onShown={focus.onShown}>
      <Text style={sheetStyles.title}>{t('couple.enter_code_title')}</Text>
      <TextInput
        ref={focus.input}
        autoFocus={focus.autoFocus}
        value={value}
        onChangeText={onChange}
        placeholder={t('couple.enter_code_placeholder')}
        placeholderTextColor={CRAYON.inkSub}
        autoCapitalize="characters"
        autoCorrect={false}
        maxLength={8}
        returnKeyType="go"
        onSubmitEditing={open}
        style={sheetStyles.input}
        testID="couple-code-input"
      />
      <CrayonButton label={t('couple.open')} disabled={!code} onPress={open} testID="couple-code-open" />
    </CrayonSheet>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CRAYON.paper },
  column: { flex: 1, width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 22, paddingBottom: 12 },
  topRow: { flexDirection: 'row', justifyContent: 'flex-end', paddingTop: 6, minHeight: 32 },
  main: { flex: 1, justifyContent: 'center', paddingBottom: 24 },
  title: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 36, color: CRAYON.ink, textAlign: 'center' },
  dateCard: { marginTop: 22, paddingVertical: 22, paddingHorizontal: 12, alignItems: 'center' },
  date: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 40, color: CRAYON.ink },
  count: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 24, color: CRAYON.ink, marginTop: 6, backgroundColor: CRAYON.highlight, paddingHorizontal: 4 },
  birthday: { marginTop: 14, paddingHorizontal: 18, paddingVertical: 2 },
  centerLink: { alignSelf: 'center', marginTop: 12, minHeight: 32, justifyContent: 'center' },
  subLink: { fontSize: 14, color: CRAYON.inkSub },
  pair: { marginTop: 34 },
  error: { fontSize: 14, color: CRAYON.danger, textAlign: 'center', marginBottom: 10 },
});

const sheetStyles = StyleSheet.create({
  title: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 28, color: CRAYON.ink, textAlign: 'center' },
  input: {
    fontSize: 24, letterSpacing: 4, textAlign: 'center', color: CRAYON.ink, paddingVertical: 10,
    borderBottomWidth: 2, borderBottomColor: CRAYON.ink,
  },
});
