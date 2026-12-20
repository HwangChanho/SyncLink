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
 *       not_couple  → 그룹 공간 초대 → 옛 참여 화면(/space/join/<코드>)으로
 *       그 밖       → 한 줄 안내 + «홈으로»
 *   - 수락 성공 → 보관한 코드 지우기 → 커플 다시 읽기 → 홈(홈 위에 축하 장면이 뜬다)
 */
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { Envelope, SeatPair } from '@/components/couple/CoupleArt';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { normalizeInviteCode } from '@/lib/coupleInvite';
import * as coupleService from '@/services/coupleService';
import type { CoupleInvitePreview, CoupleInviteErrorCode } from '@/services/coupleService';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';

/** 미리보기 상태·수락 오류 → 안내 문구 키 */
const MESSAGE_KEY: Partial<Record<CoupleInvitePreview['status'] | CoupleInviteErrorCode, string>> = {
  self: 'couple.err_self',
  full: 'couple.err_couple_space_full',
  couple_space_full: 'couple.err_couple_space_full',
  already_coupled: 'couple.err_already_coupled',
  ended: 'couple.err_couple_ended',
  couple_ended: 'couple.err_couple_ended',
  expired: 'couple.err_invite_expired',
  invite_expired: 'couple.err_invite_expired',
  max_uses: 'couple.err_invite_max_uses',
  invite_max_uses: 'couple.err_invite_max_uses',
  invite_invalid: 'couple.err_invite_invalid',
};

/** 화면 상태 */
type View_ =
  | { kind: 'loading' }
  | { kind: 'guest' }
  | { kind: 'ready'; preview: CoupleInvitePreview }
  | { kind: 'message'; key: string };

export default function CoupleAcceptScreen() {
  const { t } = useTranslation();
  const params = useLocalSearchParams<{ code: string }>();
  const code = normalizeInviteCode(params.code);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const keepPendingInvite = useCoupleStore((s) => s.keepPendingInvite);
  const dropPendingInvite = useCoupleStore((s) => s.dropPendingInvite);
  const refresh = useCoupleStore((s) => s.refresh);

  const [view, setView] = useState<View_>({ kind: 'loading' });
  const [accepting, setAccepting] = useState(false);

  /** 쓸 수 없는 초대 — 보관한 코드를 지우고 한 줄 안내로 */
  const showMessage = useCallback(async (key: string) => {
    await dropPendingInvite();
    setView({ kind: 'message', key });
  }, [dropPendingInvite]);

  // 코드·로그인 상태가 정해지면 미리보기를 읽는다
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      if (!code) { await showMessage('couple.err_invite_invalid'); return; }
      if (!isAuthenticated) {
        // 로그인 전 — 코드를 보관해 두고 로그인을 권한다
        await keepPendingInvite(code);
        if (!cancelled) setView({ kind: 'guest' });
        return;
      }
      setView({ kind: 'loading' });
      try {
        const preview = await coupleService.previewCoupleInvite(code);
        if (cancelled) return;
        if (!preview) { await showMessage('couple.err_invite_invalid'); return; }
        if (preview.status === 'not_couple') {
          // 그룹 공간 초대 — 옛 참여 화면이 처리한다
          await dropPendingInvite();
          router.replace(`/space/join/${code}`);
          return;
        }
        if (preview.status === 'ok') { setView({ kind: 'ready', preview }); return; }
        await showMessage(MESSAGE_KEY[preview.status] ?? 'couple.err_unknown');
      } catch {
        if (!cancelled) setView({ kind: 'message', key: 'couple.err_unknown' });
      }
    })();
    return () => { cancelled = true; };
  }, [code, isAuthenticated, keepPendingInvite, dropPendingInvite, showMessage]);

  /** 수락 */
  const handleAccept = useCallback(async () => {
    if (!code) return;
    setAccepting(true);
    try {
      await coupleService.acceptCoupleInvite(code);
    } catch (err) {
      const errCode = err instanceof coupleService.CoupleInviteError ? err.code : 'unknown';
      // 이미 구성원이면 성공으로 본다(두 번 누름·다른 기기에서 먼저 수락)
      if (errCode !== 'already_member') {
        setAccepting(false);
        await showMessage(MESSAGE_KEY[errCode] ?? 'couple.err_unknown');
        return;
      }
    }
    await dropPendingInvite();
    await refresh();
    router.replace('/(tabs)');
  }, [code, dropPendingInvite, refresh, showMessage]);

  /** 닫기 — 보관한 코드를 버리고 홈(또는 로그인 전이면 둘러보기)으로 */
  const handleClose = useCallback(async () => {
    await dropPendingInvite();
    router.replace('/(tabs)');
  }, [dropPendingInvite]);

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
              <Text style={styles.title} accessibilityRole="header">{t('couple.invite_arrived')}</Text>
            </View>
            <CrayonButton label={t('couple.login_to_accept')} onPress={() => router.replace('/auth/login')} testID="couple-accept-login" />
            <Text style={styles.hint}>{t('couple.login_methods')}</Text>
          </>
        )}

        {view.kind === 'ready' && (
          <>
            <View style={styles.center}>
              <SeatPair
                left={{ label: view.preview.inviter?.nickname ?? '?', color: CRAYON.butter }}
                right={{ label: t('couple.me'), empty: true }}
              />
              <Text style={styles.title} accessibilityRole="header">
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
  hint: { fontSize: 13, color: CRAYON.inkSub, textAlign: 'center', marginTop: 12 },
});
