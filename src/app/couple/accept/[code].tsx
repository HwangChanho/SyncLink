/**
 * 커플 초대 수락 — 받는 사람의 한 화면(2.0 단계 C · LEAD 12-20 «연결 흐름 2화면» · 시안 mock-simple ②).
 *
 * URL: /couple/accept/<초대 코드> — 초대 링크(딥링크)·코드 입력·로그인 뒤 이어받기가 모두 여기로 온다.
 *
 * 흐름:
 *   - 로그인 전: 코드를 기기에 보관하고 «로그인하고 수락»만 보인다(보낸 사람 정보는 로그인해야 읽을 수 있다 — 서버 함수가 로그인 사용자만).
 *     로그인 뒤 탭 레이아웃(useCoupleGate)이 보관한 코드를 보고 이 화면으로 다시 데려온다.
 *   - 로그인 뒤: 미리보기 상태
 *       ok          → 두 자리 + «○○님이 불렀어요» + 봉투(먼저 남긴 답 수) + «수락»
 *       not_couple  → 1.x 그룹 공간 초대 → «쓸 수 없는 초대» 안내
 *       그 밖       → 한 줄 안내 + «홈으로»
 *       requested   → «○○님이 확인하면 연결돼요» — 부른 사람이 «맞아요»를 누르면 저절로 홈(축하 장면)으로 간다
 *   - 이미 상대가 있어도 다른 사람의 초대는 받을 수 있다(최대 50명, 097) — 연결되면 그 상대의 홈으로 간다
 *   - 수락 = 확인 요청(096). 보관한 코드는 연결되거나 닫을 때 지운다 → 앱을 껐다 켜도 이 화면으로 돌아온다
 *   - 휴대폰 브라우저에서 열었으면 로그인 대신 «앱 받고 수락»(LEAD 12-23 «모바일은 앱을 다운받게»)
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Linking, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { Envelope, SeatPair } from '@/components/couple/CoupleArt';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { buildAppInstallUrl, buildAppOpenUrl, copyInviteForInstall, normalizeInviteCode, phoneBrowser, type PhoneBrowser } from '@/lib/coupleInvite';
import { logError } from '@/lib/errorLogger';
import * as coupleService from '@/services/coupleService';
import type { CoupleInvitePreview, CoupleInviteErrorCode } from '@/services/coupleService';
import { trackFunnel } from '@/services/funnelService';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';
import { useMyNameStore } from '@/stores/myNameStore';
import { withWait } from '@/stores/waitStore';

/** 미리보기 상태·수락 오류 → 안내 문구 키 */
const MESSAGE_KEY: Partial<Record<CoupleInvitePreview['status'] | CoupleInviteErrorCode, string>> = {
  self: 'couple.err_self',
  full: 'couple.err_couple_space_full',
  couple_space_full: 'couple.err_couple_space_full',
  already_coupled: 'couple.err_already_coupled',
  couple_limit: 'couple.err_couple_limit',
  ended: 'couple.err_couple_ended',
  couple_ended: 'couple.err_couple_ended',
  expired: 'couple.err_invite_expired',
  invite_expired: 'couple.err_invite_expired',
  max_uses: 'couple.err_invite_max_uses',
  invite_max_uses: 'couple.err_invite_max_uses',
  invite_invalid: 'couple.err_invite_invalid',
  not_couple: 'couple.err_invite_invalid', // 1.x 그룹 공간 초대
};

/** 화면 상태 */
type View_ =
  | { kind: 'loading' }
  | { kind: 'guest' }
  | { kind: 'install'; phone: Exclude<PhoneBrowser, null>; code: string }
  | { kind: 'ready'; preview: CoupleInvitePreview }
  /** 수락을 눌렀고 부른 사람의 확인을 기다린다 */
  | { kind: 'waiting'; name: string }
  /** 못 읽음(오프라인 등) — 초대는 그대로 두고 다시 시도한다 */
  | { kind: 'retry' }
  | { kind: 'message'; key: string };

/** 앱을 받으러 다녀온 초대 코드(이 탭에서만) — 스토어 페이지로 넘어갔다 «뒤로» 와도 «앱 열고 수락»이 보이게 */
const WENT_TO_STORE_KEY = 'invite_went_to_store';

/** 기다리는 동안 확인됐는지 다시 묻는 간격 */
const WAIT_POLL_MS = 5000;

export default function CoupleAcceptScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ code: string }>();
  const code = normalizeInviteCode(params.code);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const keepPendingInvite = useCoupleStore((s) => s.keepPendingInvite);
  const dropPendingInvite = useCoupleStore((s) => s.dropPendingInvite);
  const refresh = useCoupleStore((s) => s.refresh);
  const selectCouple = useCoupleStore((s) => s.selectCouple);

  const [view, setView] = useState<View_>({ kind: 'loading' });
  const [accepting, setAccepting] = useState(false);
  /** 앱을 받으러 다녀왔나(iPhone 웹) — 큰 단추가 «앱 열고 수락»으로 바뀐다 */
  const [wentToStore, setWentToStore] = useState(() => globalThis.sessionStorage?.getItem(WENT_TO_STORE_KEY) === code);
  /** «다시 시도»를 누른 횟수 — 바뀌면 미리보기를 다시 읽는다 */
  const [attempt, setAttempt] = useState(0);
  /** 수락하기 전부터 있던 연결들 — 기다리는 동안 여기 없는 것이 생기면 연결된 것이다 */
  const known = useRef<Set<string>>(new Set());

  /** 쓸 수 없는 초대 — 보관한 코드를 지우고 한 줄 안내로 */
  const showMessage = useCallback(async (key: string) => {
    await dropPendingInvite();
    setView({ kind: 'message', key });
  }, [dropPendingInvite]);

  /** 연결됨 — 보관한 코드를 지우고 그 상대의 홈으로(홈 위에 축하 장면) */
  const goHomeConnected = useCallback((spaceId: string) => withWait(async () => {
    await dropPendingInvite();
    await refresh();
    await selectCouple(spaceId);
    router.dismissTo('/(tabs)');
  }), [dropPendingInvite, refresh, selectCouple]);

  // 코드·로그인 상태가 정해지면 미리보기를 읽는다
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!code) { await showMessage('couple.err_invite_invalid'); return; }
      const phone = phoneBrowser();
      void trackFunnel(phone ? 'invite_open:phone_web' : 'invite_open:app');
      if (phone) { setView({ kind: 'install', phone, code }); return; }
      if (!isAuthenticated) {
        // 로그인 전 — 코드를 보관해 두고 로그인을 권한다
        await keepPendingInvite(code);
        if (!cancelled) setView({ kind: 'guest' });
        return;
      }
      setView({ kind: 'loading' });
      try {
        const [preview, { linked }] = await Promise.all([coupleService.previewCoupleInvite(code), coupleService.getMyCouples()]);
        if (cancelled) return;
        known.current = new Set(linked.map((c) => c.spaceId));
        if (!preview) { await showMessage('couple.err_invite_invalid'); return; }
        if (preview.status === 'ok') { setView({ kind: 'ready', preview }); return; }
        if (preview.status === 'requested') {
          await keepPendingInvite(code);
          setView({ kind: 'waiting', name: preview.inviter?.nickname ?? '' });
          return;
        }
        // 앱을 닫은 사이 확인돼 이미 연결된 초대다
        if (known.current.has(preview.spaceId)) { await goHomeConnected(preview.spaceId); return; }
        await showMessage(MESSAGE_KEY[preview.status] ?? 'couple.err_unknown');
      } catch (error) {
        logError({ context: 'couple.accept.preview', error });
        if (!cancelled) setView({ kind: 'retry' });
      }
    })();
    return () => { cancelled = true; };
  }, [code, isAuthenticated, keepPendingInvite, showMessage, goHomeConnected, attempt]);

  // 기다리는 동안: 잠깐마다 + 앱이 앞으로 올 때 확인됐는지 본다
  const waiting = view.kind === 'waiting';
  useEffect(() => {
    if (!waiting || !code) return undefined;
    let stopped = false;
    const check = async () => {
      if (stopped || AppState.currentState === 'background') return;
      try {
        const preview = await coupleService.previewCoupleInvite(code);
        if (stopped || preview?.status === 'requested') return;
        // 요청이 사라졌다 = 연결됐거나 거절됐다. 끊었던 사이면 옛 공간이 되살아나 초대의 공간과 다를 수 있다 → 새로 생긴 연결로 본다
        const { linked } = await coupleService.getMyCouples();
        if (stopped) return;
        const joined = linked.find((c) => !known.current.has(c.spaceId));
        if (joined) { stopped = true; await goHomeConnected(joined.spaceId); return; }
        stopped = true;
        await showMessage('couple.err_join_ended');
      } catch {
        // 못 읽음 — 다음 때에 다시 본다
      }
    };
    const timer = setInterval(() => { void check(); }, WAIT_POLL_MS);
    const sub = AppState.addEventListener('change', (next) => { if (next === 'active') void check(); });
    return () => { stopped = true; clearInterval(timer); sub.remove(); };
  }, [waiting, code, goHomeConnected, showMessage]);

  /** 수락 = 확인 요청. 부른 사람이 누군지 알아보게, 이름이 없으면 먼저 묻는다 */
  const handleAccept = useCallback(async () => {
    if (!code || view.kind !== 'ready') return;
    if (!await useMyNameStore.getState().ensure()) return;
    const { inviter, spaceId } = view.preview;
    const name = inviter?.nickname ?? '';
    setAccepting(true);
    try {
      await coupleService.acceptCoupleInvite(code);
    } catch (err) {
      const errCode = err instanceof coupleService.CoupleInviteError ? err.code : 'unknown';
      setAccepting(false);
      if (errCode === 'already_member') { await goHomeConnected(spaceId); return; } // 이미 연결됨
      if (errCode === 'unknown') {
        logError({ context: 'couple.accept.request', error: err });
        setView({ kind: 'retry' });
        return;
      }
      await showMessage(MESSAGE_KEY[errCode] ?? 'couple.err_unknown');
      return;
    }
    void trackFunnel('invite_accept');
    await keepPendingInvite(code);
    setAccepting(false);
    setView({ kind: 'waiting', name });
  }, [code, view, goHomeConnected, keepPendingInvite, showMessage]);

  /** 닫기 — 기다리던 요청은 거두고, 보관한 코드를 버리고 홈(또는 로그인 전이면 둘러보기)으로 */
  const handleClose = useCallback(() => withWait(async () => {
    if (waiting) await coupleService.cancelCoupleJoin().catch((error: unknown) => { logError({ context: 'couple.accept.cancel', error }); });
    await dropPendingInvite();
    router.dismissTo('/(tabs)');
  }), [dropPendingInvite, waiting]);

  /** 앱 받으러 가기 — iPhone 스토어는 코드를 넘겨주지 않아 초대를 복사해 두고, 앱이 첫 실행에 읽는다 */
  const handleInstall = (phone: Exclude<PhoneBrowser, null>, inviteCode: string) => {
    const url = buildAppInstallUrl(phone, inviteCode);
    if (phone === 'android') { void Linking.openURL(url); return; }
    copyInviteForInstall(inviteCode);
    setWentToStore(true);
    window.sessionStorage.setItem(WENT_TO_STORE_KEY, inviteCode);
    window.location.assign(url);
  };
  /** 깔린 앱 열기(iPhone 웹). 새 탭으로 열면 돌아왔을 때 빈 탭이 남으므로 스토어도 앱도 같은 탭에서 연다 */
  const handleOpenApp = (inviteCode: string) => { window.location.assign(buildAppOpenUrl(inviteCode)); };

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom', 'left', 'right']}>
      {/* 폭 480 기둥 — 넓은 화면(웹·iPad)에서도 휴대폰처럼 가운데 한 줄 */}
      <View style={styles.column}>
        <Pressable onPress={handleClose} hitSlop={12} style={styles.close} accessibilityRole="button" accessibilityLabel={t('couple.close')} testID="couple-accept-close">
          <Ionicons name="close" size={26} color={CRAYON.inkSub} />
        </Pressable>

        {view.kind === 'loading' && (
          <View style={styles.center}><ActivityIndicator color={CRAYON.coral} /></View>
        )}

        {view.kind === 'guest' && (
          <>
            <View style={styles.center}>
              <Envelope width={128} />
              <Text style={styles.title} accessibilityRole="header" lineBreakStrategyIOS="hangul-word">{t('couple.invite_arrived')}</Text>
            </View>
            <CrayonButton label={t('couple.login_to_accept')} onPress={() => router.replace('/auth/login')} testID="couple-accept-login" />
            <Text style={styles.hint}>{t('couple.login_methods')}</Text>
          </>
        )}

        {view.kind === 'install' && (
          <>
            <View style={styles.center}>
              <Envelope width={128} />
              <Text style={styles.title} accessibilityRole="header" lineBreakStrategyIOS="hangul-word">{t('couple.invite_arrived')}</Text>
              <Text style={styles.code} selectable>{view.code}</Text>
            </View>
            {wentToStore ? (
              <>
                <CrayonButton label={t('couple.app_open')} onPress={() => handleOpenApp(view.code)} testID="couple-accept-open-app" />
                <Pressable onPress={() => handleInstall(view.phone, view.code)} hitSlop={10} accessibilityRole="link" testID="couple-accept-install-again">
                  <Text style={[styles.hint, styles.link]}>{t('couple.app_get_again')}</Text>
                </Pressable>
              </>
            ) : (
              <>
                <CrayonButton label={t('couple.app_get')} onPress={() => handleInstall(view.phone, view.code)} testID="couple-accept-install" />
                {view.phone === 'ios' && (
                  <Pressable onPress={() => handleOpenApp(view.code)} hitSlop={10} accessibilityRole="link" testID="couple-accept-open-app">
                    <Text style={[styles.hint, styles.link]}>{t('couple.app_have')}</Text>
                  </Pressable>
                )}
              </>
            )}
          </>
        )}

        {view.kind === 'waiting' && (
          <>
            <View style={styles.center} testID="couple-accept-waiting">
              <SeatPair left={{ label: view.name, color: CRAYON.butter }} right={{ label: t('couple.me'), color: CRAYON.sky }} />
              <Text style={styles.title} accessibilityRole="header" lineBreakStrategyIOS="hangul-word">{t('couple.accept_waiting', { name: view.name })}</Text>
              <ActivityIndicator color={CRAYON.coral} />
            </View>
            <CrayonButton label={t('couple.accept_cancel')} variant="secondary" onPress={handleClose} testID="couple-accept-cancel" />
          </>
        )}

        {view.kind === 'retry' && (
          <>
            <View style={styles.center}>
              <Envelope width={110} />
              <Text style={styles.message}>{t('couple.err_unknown')}</Text>
            </View>
            <CrayonButton label={t('common.retry')} onPress={() => { setView({ kind: 'loading' }); setAttempt((n) => n + 1); }} testID="couple-accept-retry" />
          </>
        )}

        {view.kind === 'ready' && (
          <>
            <View style={styles.center}>
              <SeatPair
                left={{ label: view.preview.inviter?.nickname ?? '?', color: CRAYON.butter }}
                right={{ label: t('couple.me'), empty: true }}
              />
              <Text style={styles.title} accessibilityRole="header" lineBreakStrategyIOS="hangul-word">
                {t('couple.accept_title', { name: view.preview.inviter?.nickname ?? '' })}
              </Text>
              <View style={styles.envelope}>
                <Envelope width={120} badge={view.preview.waitingAnswers} />
              </View>
            </View>
            <CrayonButton label={t('couple.accept')} onPress={handleAccept} loading={accepting} testID="couple-accept-accept" />
          </>
        )}

        {view.kind === 'message' && (
          <>
            <View style={styles.center}>
              <Envelope width={110} locked />
              <Text style={styles.message}>{t(view.key)}</Text>
            </View>
            <CrayonButton label={t('couple.go_home')} variant="secondary" onPress={handleClose} testID="couple-accept-home" />
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CRAYON.paper },
  column: { flex: 1, width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 22, paddingBottom: 16 },
  close: { alignSelf: 'flex-start', marginTop: 6, minWidth: 44, minHeight: 44, justifyContent: 'center' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 18 },
  title: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 32, color: CRAYON.ink, textAlign: 'center' },
  envelope: { marginTop: 10 },
  message: { fontSize: 17, color: CRAYON.ink, textAlign: 'center' },
  code: { fontSize: 24, letterSpacing: 4, color: CRAYON.inkSub },
  link: { textDecorationLine: 'underline', minHeight: 32 },
  hint: { fontSize: 13, color: CRAYON.inkSub, textAlign: 'center', marginTop: 12 },
});
