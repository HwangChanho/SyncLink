/**
 * CoupleMy — 2.0 마이 화면(시안 docs/design/couple-2.0/mock-my.png ①, 크레용 다이어리).
 *
 * 위에서부터:
 *   1. 제목 한 줄
 *   2. 두 사람 동그라미(나 = 버터 · 상대 = 하늘, 사이에 하트) + «2026. 2. 11.부터 · 312일째»
 *      - 내 동그라미를 누르면 «내 이름» 한 줄 시트(상대에게 보이는 이름)
 *   3. 카드: 상대(누르면 바꾸기·새 상대 부르기, 상대가 있을 때) · 사귄 날 · 상대 생일(누르면 날짜 고르기 — 연결 전에도) · 기념일
 *   4. Pro 카드(버터색): Free → 결제 화면 · 내가 결제 → 스토어 구독 관리(Apple 3.1.2 — 앱 안에 관리 진입 필수) ·
 *      상대가 결제 → «○○님 덕분에»(내가 관리할 구독이 없으니 혜택 화면을 연다).
 *      내가 결제했고 상대가 둘 이상이면 «함께 쓰는 상대»를 고른다(097 — 한 사람과만)
 *   5. 카드: 알림 · 언어 · 위치 공유 · 연결 관리(상대가 있을 때) · 지난 기록(끊긴 지 90일 안) · 문의하기
 *   6. 카드: 계정(로그아웃·탈퇴 — 스토어 필수) · 앱 잠금(앱만) · 국가
 *   7. 아래 작은 글: 별점 남기기 · 오픈소스 라이선스 · 앱 버전
 *
 *   8. 맨 아래 광고 한 줄(Free 만)
 *
 * 시안에 있지만 아직 안 넣은 줄(보고에 적음): 기념일(관리 화면 없음).
 * 옛 마이(사진 올리기·이름 자동 저장·다크 모드 토글·분류·노트·운동 통계)는 12-21 에 빠졌다 — git 기록에 있다.
 */
import { useState, useCallback, useMemo } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import Constants from 'expo-constants';
import { useTranslation } from 'react-i18next';
import { FreeBannerAd } from '@/components/ads/FreeBannerAd';
import { Text } from '@/components/common/AppText';
import { HeartMark, Seat } from '@/components/couple/CoupleArt';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonInputSheet } from '@/components/couple/CrayonInputSheet';
import { CrayonRow } from '@/components/couple/CrayonRow';
import { StartedOnPicker } from '@/components/couple/home/StartedOnPicker';
import { PartnerSheet } from '@/components/couple/PartnerSheet';
import { SwitchPartnerSheet } from '@/components/couple/SwitchPartnerSheet';
import { CRAYON, CRAYON_DISPLAY_FONT, SETTINGS_CARD } from '@/constants/coupleTheme';
import { useProPartner } from '@/hooks/useProPartner';
import { daysTogether, formatDay } from '@/lib/coupleDays';
import { logError } from '@/lib/errorLogger';
import { recall, remember } from '@/lib/spaceCache';
import { birthdayTitle, listCoupleAnniversaries, myPartnerBirthday, setPartnerBirthday, type CoupleAnniversary } from '@/services/coupleAnniversaryService';
import * as coupleService from '@/services/coupleService';
import type { CoupleSummary } from '@/services/coupleService';
import { syncMilestoneReminders } from '@/services/milestoneReminderService';
import { manageSubscriptions } from '@/services/purchaseService';
import { getStoreUrl, openStoreListing } from '@/services/storeReviewService';
import { useAuthStore } from '@/stores/authStore';
import { saveMyName } from '@/stores/myNameStore';
import { useCoupleStore } from '@/stores/coupleStore';
import { useOnboardingStore } from '@/stores/onboardingStore';
import { useSubscriptionStore } from '@/stores/subscriptionStore';
import { withWait } from '@/stores/waitStore';

/** 빌드 시점 앱 버전(app.json) — 아래 작은 글에 보인다 */
const APP_VERSION = Constants.expoConfig?.version ?? '?';
/** 스토어 등록정보 주소 — 웹에서는 null 이라 «별점 남기기»를 그리지 않는다 */
const STORE_URL = getStoreUrl();
/** 언어 줄 오른쪽에 보일 이름(그 언어 글자로) — settings/language 화면과 같은 표기 */
const LANGUAGE_NAME: Record<string, string> = { ko: '한국어', en: 'English', ja: '日本語', zh: '中文' };

export interface CoupleMyProps {
  couple: CoupleSummary;
}

export function CoupleMy({ couple }: CoupleMyProps) {
  const { t, i18n } = useTranslation();
  const user = useAuthStore((s) => s.user);
  const plan = useSubscriptionStore((s) => s.plan);
  const ownPlan = useSubscriptionStore((s) => s.ownPlan);
  const refreshCouple = useCoupleStore((s) => s.refresh);
  const openGuide = useOnboardingStore((s) => s.open);
  const hasEnded = useCoupleStore((s) => s.ended.length > 0);

  const couples = useCoupleStore((s) => s.couples);
  const { shared, choose } = useProPartner();
  /** 지금 열린 상대 고르기 — 보는 상대 / Pro 를 함께 쓸 상대 */
  const [picking, setPicking] = useState<'partner' | 'pro' | null>(null);
  const [proFailed, setProFailed] = useState(false);

  const [nameOpen, setNameOpen] = useState(false);
  const [savingDate, setSavingDate] = useState(false);
  /** 저장 실패 한 줄(사귄 날) */
  const [notice, setNotice] = useState<string | null>(null);

  // ── 사귄 날 저장 — 홈과 같은 흐름(저장 → 커플 다시 읽기) ───────────────────────────────
  const pickDate = useCallback((value: string) => withWait(async () => {
    setSavingDate(true);
    setNotice(null);
    try {
      await coupleService.setStartedOn(couple.spaceId, value);
      await refreshCouple();
    } catch {
      setNotice(t('couple.err_unknown'));
    } finally {
      setSavingDate(false);
    }
  }), [couple.spaceId, refreshCouple, t]);

  // ── 상대 생일 — 넣어 둔 것을 읽고, 고르면 바로 저장한다 ─────────────────────────────────
  const { spaceId } = couple;
  /** 이 공간의 기념일(다른 상대로 바꾸면 spaceId 가 달라 쓰지 않는다) */
  const [loaded, setLoaded] = useState<{ spaceId: string; list: CoupleAnniversary[] } | null>(null);
  const birthday = useMemo(
    () => myPartnerBirthday(loaded?.spaceId === spaceId ? loaded.list : recall<CoupleAnniversary[]>('anniversaries', spaceId) ?? null)?.date ?? null,
    [loaded, spaceId],
  );
  const loadBirthday = useCallback(async () => {
    const list = await listCoupleAnniversaries(spaceId);
    remember('anniversaries', spaceId, list);
    setLoaded({ spaceId, list });
  }, [spaceId]);
  // 못 읽으면 보이던 값을 그대로 둔다
  useFocusEffect(useCallback(() => { loadBirthday().catch(() => undefined); }, [loadBirthday]));
  const [savingBirthday, setSavingBirthday] = useState(false);
  const pickBirthday = useCallback((value: string) => withWait(async () => {
    setSavingBirthday(true);
    setNotice(null);
    try {
      await setPartnerBirthday(spaceId, value);
      await loadBirthday();
      syncMilestoneReminders(useCoupleStore.getState().couples, t).catch((error: unknown) => {
        void logError({ context: 'milestoneReminders.sync', error });
      });
    } catch {
      setNotice(t('couple.err_unknown'));
    } finally {
      setSavingBirthday(false);
    }
  }), [spaceId, loadBirthday, t]);

  // ── Pro 카드 누름: 내가 결제(앱) → 스토어 구독 관리 · 그 밖 → 결제·혜택 화면 ─────────────────
  const openPro = useCallback(() => {
    if (ownPlan === 'pro' && Platform.OS !== 'web') {
      manageSubscriptions().catch((error: unknown) => logError({ context: 'manageSubscriptions', error }));
    } else {
      router.push('/subscription/paywall');
    }
  }, [ownPlan]);

  const partnerName = couple.partner ? (couple.partner.nickname || t('couple.q_partner_default')) : null;
  const canShare = ownPlan === 'pro' && couples.length > 1;
  /** Pro 줄 작은 글 — Free 는 권유 한 줄, 상대가 결제했으면 고마움 한 줄(상대가 여럿이면 누구 덕분인지 앱은 모른다) */
  const proSub = plan !== 'pro' ? t('couple.my_pro_free_sub')
    : ownPlan !== 'pro' && partnerName && couples.length === 1 ? t('couple.my_pro_thanks', { name: partnerName }) : undefined;

  const days = couple.startedOn ? daysTogether(couple.startedOn) : null;
  const sinceLine = couple.startedOn
    ? `${t('couple.h_since', { date: formatDay(couple.startedOn, i18n.language) })}${days != null ? ` · ${t('couple.day_count', { count: days })}` : ''}`
    : null;
  const myName = user?.nickname ?? '';
  const lang = (i18n.language ?? 'ko').slice(0, 2);

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.column} showsVerticalScrollIndicator={false} testID="couple-my">
        <Text style={styles.title} accessibilityRole="header">{t('tabs.my')}</Text>

        {/* 두 사람 — 내 동그라미를 누르면 이름 고치기 */}
        <View style={styles.people}>
          <Pressable
            onPress={() => setNameOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={t('couple.my_name')}
            testID="couple-my-me"
          >
            <Seat label={myName || t('couple.me')} size={SEAT_SIZE} />
          </Pressable>
          <HeartMark />
          {partnerName
            ? <Seat label={partnerName} color={CRAYON.sky} size={SEAT_SIZE} />
            : <Seat label="?" empty size={SEAT_SIZE} />}
        </View>
        {sinceLine && <Text style={styles.since} testID="couple-my-since">{sinceLine}</Text>}

        {/* 상대 · 사귄 날 */}
        <CrayonBox seed={41} style={styles.card}>
          {partnerName && (
            <CrayonRow label={t('couple.partners')} value={partnerName} onPress={() => setPicking('partner')} testID="couple-my-partner" />
          )}
          <StartedOnPicker value={couple.startedOn} saving={savingDate} onPick={(v) => { void pickDate(v); }} testID="couple-my-started-on">
            <CrayonRow
              label={t('couple.my_started_on')}
              value={couple.startedOn ? formatDay(couple.startedOn, i18n.language) : t('couple.my_set')}
            />
          </StartedOnPicker>
          <StartedOnPicker value={birthday} saving={savingBirthday} onPick={(v) => { void pickBirthday(v); }} allowFuture label={birthdayTitle(spaceId)} testID="couple-my-partner-birthday">
            <CrayonRow label={birthdayTitle(spaceId)} value={birthday ? formatDay(birthday, i18n.language) : t('couple.my_set')} />
          </StartedOnPicker>
          <CrayonRow label={t('couple.a_title')} onPress={() => router.push('/couple/anniversaries')} testID="couple-my-anniversaries" last />
        </CrayonBox>
        {notice && <Text style={styles.notice}>{notice}</Text>}

        {/* Pro — 한 명이 결제하면 둘 다 */}
        <CrayonBox seed={43} fill={PRO_FILL} style={styles.card}>
          <CrayonRow
            label="Pro"
            sub={proSub}
            value={plan === 'pro' ? t('couple.my_pro_active') : undefined}
            onPress={openPro}
            testID="couple-my-pro"
            last={!canShare}
          />
          {canShare && (
            <CrayonRow
              label={t('couple.my_pro_with')}
              value={shared ? (shared.partner?.nickname || t('couple.q_partner_default')) : undefined}
              onPress={() => { setProFailed(false); setPicking('pro'); }}
              testID="couple-my-pro-with"
              last
            />
          )}
        </CrayonBox>

        {/* 알림 · 언어 · 문의하기 */}
        <CrayonBox seed={47} style={styles.card}>
          <CrayonRow label={t('couple.my_notifications')} onPress={() => router.push('/settings/notifications')} testID="couple-my-notifications" />
          <CrayonRow label={t('couple.my_language')} value={LANGUAGE_NAME[lang] ?? lang} onPress={() => router.push('/settings/language')} testID="couple-my-language" />
          <CrayonRow label={t('couple.loc_title')} onPress={() => router.push('/couple/location')} testID="couple-my-location" />
          {couple.partner && (
            <CrayonRow label={t('couple.my_connection')} onPress={() => router.push('/couple/end')} testID="couple-my-connection" />
          )}
          {hasEnded && (
            <CrayonRow label={t('couple.my_past')} onPress={() => router.push('/couple/ended')} testID="couple-my-past" />
          )}
          <CrayonRow label={t('couple.my_guide')} onPress={openGuide} testID="couple-my-guide" />
          <CrayonRow label={t('couple.my_support')} onPress={() => router.push('/settings/support')} testID="couple-my-support" last />
        </CrayonBox>

        {/* 계정 · 앱 잠금(앱만 — 브라우저엔 생체 인증이 없다) · 국가 */}
        <CrayonBox seed={53} style={styles.card}>
          <CrayonRow label={t('couple.my_account')} onPress={() => router.push('/settings/account')} testID="couple-my-account" />
          {Platform.OS !== 'web' && (
            <CrayonRow label={t('couple.my_app_lock')} onPress={() => router.push('/settings/app-lock')} testID="couple-my-app-lock" />
          )}
          <CrayonRow label={t('couple.my_country')} onPress={() => router.push('/settings/country')} testID="couple-my-country" last />
        </CrayonBox>

        {/* 작은 글 — 별점 · 라이선스 · 버전 */}
        <View style={styles.footer}>
          {STORE_URL !== null && (
            <Pressable onPress={() => void openStoreListing()} hitSlop={8} accessibilityRole="link">
              <Text style={styles.footerLink}>{t('couple.my_rate')}</Text>
            </Pressable>
          )}
          <Pressable onPress={() => router.push('/settings/licenses')} hitSlop={8} accessibilityRole="link" testID="couple-my-licenses">
            <Text style={styles.footerLink}>{t('couple.my_licenses')}</Text>
          </Pressable>
          <Text style={styles.footerText}>{`v${APP_VERSION}`}</Text>
        </View>
      </ScrollView>
      <FreeBannerAd style={styles.ad} />

      <SwitchPartnerSheet visible={picking === 'partner'} onClose={() => setPicking(null)} />
      <PartnerSheet
        visible={picking === 'pro'}
        onClose={() => setPicking(null)}
        title={t('couple.my_pro_with')}
        couples={couples}
        selectedId={shared?.spaceId ?? null}
        onSelect={(id) => { void choose(id).then((ok) => { if (ok) setPicking(null); else setProFailed(true); }); }}
        notice={proFailed ? t('couple.err_unknown') : null}
        testID="couple-pro-partners"
      />
      <CrayonInputSheet
        visible={nameOpen}
        title={t('couple.my_name')}
        placeholder={t('couple.my_name_placeholder')}
        initialValue={myName}
        maxLength={20}
        onClose={() => setNameOpen(false)}
        onSave={saveMyName}
        testID="couple-my-name-sheet"
        inputTestID="couple-my-name-input"
        saveTestID="couple-my-name-save"
      />
    </SafeAreaView>
  );
}

/** Pro 카드 바탕 — 시안의 옅은 버터색 */
const PRO_FILL = '#FFF4D2';
/** 두 사람 동그라미 지름 */
const SEAT_SIZE = 72;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CRAYON.paper },
  column: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 20, paddingBottom: 32, gap: 14 },
  ad: { alignItems: 'center' },
  title: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 28, color: CRAYON.ink, paddingTop: 12 },
  people: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 18, paddingTop: 4 },
  since: { textAlign: 'center', fontSize: 13, color: CRAYON.inkSub, marginTop: -4 },
  card: SETTINGS_CARD,
  notice: { fontSize: 13, color: CRAYON.danger, textAlign: 'center' },
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 14, paddingTop: 4 },
  footerLink: { fontSize: 12, color: CRAYON.inkSub, textDecorationLine: 'underline' },
  footerText: { fontSize: 12, color: CRAYON.inkSub },
});
