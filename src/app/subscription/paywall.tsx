/**
 * Pro 결제 화면(2.0 · 시안 docs/design/couple-2.0/mock-simple2.png ④, 크레용 다이어리).
 *
 * 한 화면 = 두 사람 동그라미 → 제목 한 줄(«한 명 결제 = 둘 다 Pro») → 혜택 그림 4개 → 가격 → 주 버튼 하나.
 *   - 혜택은 실제로 작동하는 것만 적는다(LEAD 12-21): 광고 없음 · 사진 넉넉히(무료는 둘이 합쳐 100장) ·
 *     콕 찌르기 무제한(무료 하루 1번) · 말로 일정 넣기 넉넉히(무료 하루 5번). 넷 다 «둘 중 한 명이 Pro 면 둘 다».
 *   - 이미 Pro(내 구독 또는 상대 덕분)면 가격·결제 버튼 대신 그 사실을 보인다 — 두 번 결제하지 않게.
 *     그래서 결제가 끝나면 따로 알림 창 없이 이 화면이 «둘 다 Pro» 로 바뀐다.
 *   - 가격은 스토어에서 받은 값만 보인다. 못 받으면 «다시 시도»(전에는 원화 고정 가격·팔지 않는 연간 가격이 보였다).
 *   - 파는 상품은 월간($rc_monthly) 하나. RevenueCat 의 연간 칸에는 월간 상품이 잘못 붙어 있어(Build-102)
 *     쓰지 않는다. 연간 상품을 스토어에 등록하면 가격 카드를 하나 더 둔다.
 *   - 웹은 결제가 안 된다 → 앱에서 하라고 한 줄로 알린다.
 * 스토어 필수: 구매 복원 · 자동 갱신 안내 · 이용 약관/개인정보 링크(Apple 3.1.2(c)).
 *
 * 여는 곳: 마이의 Pro 줄 · 사진 100장이 찼을 때(?from=photos) · AI 하루 한도 시트.
 */
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import type { PurchasesPackage } from 'react-native-purchases';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { Seat, SeatPair } from '@/components/couple/CoupleArt';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonPerk, CrayonPerks, PERK_FILL } from '@/components/couple/CrayonPerk';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { logError } from '@/lib/errorLogger';
import { COUPLE_PHOTO_FREE_LIMIT } from '@/services/couplePhotoService';
import {
  checkProStatus, getOfferings, isPurchaseCancelled, manageSubscriptions, purchasePackage, restorePurchases,
} from '@/services/purchaseService';
import { useAuthStore } from '@/stores/authStore';
import { useProPartner } from '@/hooks/useProPartner';
import { useCoupleStore } from '@/stores/coupleStore';
import { useSubscriptionStore } from '@/stores/subscriptionStore';
import { withWait } from '@/stores/waitStore';

/** 이용 약관 — 따로 만들기 전까지 Apple 표준 EULA */
const EULA_URL = 'https://www.apple.com/legal/internet-services/itunes/dev/stdeula/';
const PRIVACY_URL = 'https://www.notion.so/34aabec15d588054bc31d0b6f5f51c0b';
/** RevenueCat 월간 상품 칸 이름 */
const MONTHLY_ID = '$rc_monthly';
/** 웹에는 스토어 결제가 없다 */
const CAN_PURCHASE = Platform.OS !== 'web';

/** 가격 불러오기 상태 */
type PriceState = { phase: 'loading' } | { phase: 'error' } | { phase: 'ready'; pkg: PurchasesPackage };

/** 닫기 — 앞 화면이 없으면(주소로 바로 들어옴) 홈으로 */
function close(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)');
}

export default function PaywallScreen() {
  const { t } = useTranslation();
  const { from } = useLocalSearchParams<{ from?: string }>();
  const myName = useAuthStore((s) => s.user?.nickname ?? '');
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const coupleState = useCoupleStore((s) => s.state);
  const refreshCouple = useCoupleStore((s) => s.refresh);
  const plan = useSubscriptionStore((s) => s.plan);
  const ownPlan = useSubscriptionStore((s) => s.ownPlan);
  const many = useCoupleStore((s) => s.couples.length > 1);
  const { shared } = useProPartner();
  /** 상대가 여럿인데 그중 누가 나눠 줬다 — 누구인지는 앱이 모른다 → 상대 자리를 비운다 */
  const givenByUnknown = many && plan === 'pro' && ownPlan !== 'pro';
  /** 함께 Pro 가 되는(된) 상대 */
  const partnerName = shared && !givenByUnknown ? (shared.partner?.nickname || t('couple.q_partner_default')) : null;
  const setPlan = useSubscriptionStore((s) => s.setPlan);

  const [price, setPrice] = useState<PriceState>({ phase: 'loading' });
  /** 결제·복원 중(버튼을 두 번 누르지 못하게) */
  const [busy, setBusy] = useState(false);
  /** 결과 한 줄(실패·복원할 구독 없음) */
  const [notice, setNotice] = useState<string | null>(null);

  const isPro = plan === 'pro';
  /** 스토어에 관리할 구독이 있나 — 결제 없이 Pro 인 계정에게 «구독 없음» 빈 창을 열지 않으려고 본다 */
  const [hasStoreSub, setHasStoreSub] = useState(false);

  useEffect(() => {
    if (!CAN_PURCHASE || ownPlan !== 'pro') return undefined;
    let alive = true;
    // 못 물어봤으면 보인다 — 결제한 사람이 해지할 길을 잃으면 안 된다(Apple 3.1.2)
    checkProStatus().catch(() => true).then((has) => { if (alive) setHasStoreSub(has); });
    return () => { alive = false; };
  }, [ownPlan]);

  /** 스토어에서 월간 상품을 받는다 */
  const loadPrice = useCallback(async () => {
    setPrice({ phase: 'loading' });
    try {
      const pkg = (await getOfferings()).find((p) => p.identifier === MONTHLY_ID);
      setPrice(pkg ? { phase: 'ready', pkg } : { phase: 'error' });
    } catch (error) {
      logError({ context: 'paywall.offerings', error });
      setPrice({ phase: 'error' });
    }
  }, []);

  // 탭을 거치지 않고 바로 열리면 상대도 «상대 덕분에 Pro»도 모른다(두 번 결제할 수 있다) → 여기서 읽는다
  useEffect(() => { if (isAuthenticated && coupleState === 'idle') void refreshCouple(); }, [isAuthenticated, coupleState, refreshCouple]);

  useEffect(() => {
    if (CAN_PURCHASE && !isPro) void loadPrice();
  }, [loadPrice, isPro]);

  /**
   * 결제·복원 공통 틀 — 진행 표시, 취소는 조용히, 실패는 한 줄로.
   * @param run        - 실제 요청. true = Pro 권한이 켜짐
   * @param noneNotice - 요청은 끝났지만 Pro 권한이 없을 때 보일 말
   * @param failNotice - 실패했을 때 보일 말
   */
  const perform = useCallback(async (run: () => Promise<boolean>, noneNotice: string, failNotice: string) => {
    setBusy(true);
    setNotice(null);
    try {
      if (await run()) setPlan('pro');
      else setNotice(noneNotice);
    } catch (error) {
      if (!isPurchaseCancelled(error)) {
        logError({ context: 'paywall.purchase', error });
        setNotice(failNotice);
      }
    } finally {
      setBusy(false);
    }
  }, [setPlan]);

  const title = isPro
    ? { lead: ownPlan !== 'pro' && partnerName ? t('paywall.thanks_to', { name: partnerName }) : null, mark: t('paywall.both_pro') }
    : { lead: t('paywall.one_pays'), mark: t('paywall.both_pro') };

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.column} showsVerticalScrollIndicator={false} testID="paywall">
        {/* 닫기 · 복원 */}
        <View style={styles.bar}>
          <Pressable onPress={close} hitSlop={8} style={styles.barBtn} accessibilityRole="button" accessibilityLabel={t('common.close')} testID="paywall-close">
            <Ionicons name="close" size={26} color={CRAYON.inkSub} />
          </Pressable>
          {CAN_PURCHASE && !isPro && (
            <Pressable
              onPress={() => { void perform(() => withWait(restorePurchases), t('paywall.restore_none'), t('paywall.err_restore')); }}
              disabled={busy}
              hitSlop={8}
              style={styles.barBtn}
              accessibilityRole="button"
              testID="paywall-restore"
            >
              <Text style={styles.barText}>{t('paywall.restore')}</Text>
            </Pressable>
          )}
        </View>

        {givenByUnknown ? (
          <View style={styles.alone}><Seat label={myName || t('couple.me')} /></View>
        ) : (
          <SeatPair
            left={{ label: myName || t('couple.me'), color: CRAYON.butter }}
            right={partnerName ? { label: partnerName, color: CRAYON.sky } : { label: '?', empty: true }}
          />
        )}

        {/* 제목 한 줄 — 뒷말에 형광펜 */}
        <View style={styles.titleRow} testID={isPro ? 'paywall-active' : 'paywall-title'}>
          {title.lead && <Text style={styles.title}>{title.lead}</Text>}
          <View>
            <View style={styles.highlight} />
            <Text style={styles.title}>{title.mark}</Text>
          </View>
        </View>
        {from === 'photos' && !isPro && (
          <Text style={styles.reason}>{t('paywall.photos_full', { limit: COUPLE_PHOTO_FREE_LIMIT })}</Text>
        )}

        {/* 혜택 그림 4개 */}
        <CrayonPerks>
          <CrayonPerk seed={61} fill={PERK_FILL.pink} label={t('paywall.perk_ads')}><NoAdsMark /></CrayonPerk>
          <CrayonPerk seed={67} fill={PERK_FILL.sky} label={t('paywall.perk_photos')} icon="images-outline" />
          <CrayonPerk seed={71} fill={PERK_FILL.butter} label={t('paywall.perk_nudge')} icon="hand-left-outline" />
          <CrayonPerk seed={73} fill={PERK_FILL.pink} label={t('paywall.perk_ai')} icon="mic-outline" />
        </CrayonPerks>

        {/* 이미 Pro — 스토어에서 산 내 구독이면 구독 관리로 */}
        {isPro && ownPlan === 'pro' && hasStoreSub && (
          <CrayonButton
            label={t('paywall.manage')}
            variant="secondary"
            onPress={() => { manageSubscriptions().catch((error: unknown) => logError({ context: 'manageSubscriptions', error })); }}
            testID="paywall-manage"
          />
        )}

        {!isPro && !CAN_PURCHASE && <Text style={styles.webOnly} testID="paywall-web-only">{t('paywall.web_only')}</Text>}

        {!isPro && CAN_PURCHASE && (
          <>
            {price.phase === 'error' ? (
              <>
                <Text style={styles.webOnly}>{t('paywall.price_error')}</Text>
                <CrayonButton label={t('common.retry')} variant="secondary" onPress={() => { void loadPrice(); }} testID="paywall-retry" />
              </>
            ) : (
              <>
                <CrayonBox seed={79} fill={PERK_FILL.butter} style={styles.price} testID="paywall-price">
                  {price.phase === 'loading' ? <ActivityIndicator color={CRAYON.coral} /> : (
                    <>
                      <Text style={styles.priceLabel}>{t('paywall.monthly')}</Text>
                      <Text style={styles.priceValue}>{price.pkg.product.priceString}</Text>
                    </>
                  )}
                </CrayonBox>
                <CrayonButton
                  label={t('paywall.cta')}
                  loading={busy}
                  disabled={price.phase !== 'ready'}
                  onPress={() => {
                    if (price.phase !== 'ready') return;
                    void perform(() => purchasePackage(price.pkg), t('paywall.err_unconfirmed'), t('paywall.err_purchase'));
                  }}
                  testID="paywall-cta"
                />
              </>
            )}
            {notice && <Text style={styles.notice} testID="paywall-notice">{notice}</Text>}
            <Text style={styles.legal}>{t('paywall.legal')}</Text>
          </>
        )}

        <View style={styles.links}>
          <Pressable onPress={() => { void Linking.openURL(EULA_URL); }} hitSlop={8} accessibilityRole="link">
            <Text style={styles.link}>{t('paywall.eula')}</Text>
          </Pressable>
          <Pressable onPress={() => { void Linking.openURL(PRIVACY_URL); }} hitSlop={8} accessibilityRole="link">
            <Text style={styles.link}>{t('paywall.privacy')}</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

/** «AD» 네모에 빨간 사선 — 광고 없음 */
function NoAdsMark() {
  return (
    <View style={styles.adBox}>
      <Text style={styles.adText}>AD</Text>
      <View style={styles.adSlash} />
    </View>
  );
}

const styles = StyleSheet.create({
  alone: { alignItems: 'center' },
  screen: { flex: 1, backgroundColor: CRAYON.paper },
  column: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 20, paddingBottom: 32, gap: 18 },
  bar: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 48 },
  barBtn: { minWidth: 44, minHeight: 44, justifyContent: 'center' },
  barText: { fontSize: 14, color: CRAYON.inkSub, textAlign: 'right' },
  titleRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', columnGap: 10 },
  title: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 30, lineHeight: 38, color: CRAYON.ink },
  highlight: { position: 'absolute', left: -4, right: -4, bottom: 4, height: 12, backgroundColor: CRAYON.highlight, borderRadius: 3 },
  reason: { fontSize: 14, color: CRAYON.inkSub, textAlign: 'center', marginTop: -10 },
  adBox: { borderWidth: 2, borderColor: CRAYON.ink, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1 },
  adText: { fontSize: 12, fontWeight: '700', color: CRAYON.ink },
  adSlash: {
    position: 'absolute', left: -5, right: -5, top: '50%', height: 2.5, borderRadius: 2,
    backgroundColor: CRAYON.danger, transform: [{ rotate: '-35deg' }],
  },
  price: { minHeight: 84, alignItems: 'center', justifyContent: 'center', gap: 2, paddingVertical: 12 },
  priceLabel: { fontSize: 14, color: CRAYON.inkSub },
  priceValue: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 30, color: CRAYON.ink },
  webOnly: { fontSize: 15, color: CRAYON.ink, textAlign: 'center' },
  notice: { fontSize: 13, color: CRAYON.danger, textAlign: 'center' },
  legal: { fontSize: 12, lineHeight: 17, color: CRAYON.inkSub, textAlign: 'center' },
  links: { flexDirection: 'row', justifyContent: 'center', gap: 16 },
  link: { fontSize: 12, color: CRAYON.inkSub, textDecorationLine: 'underline' },
});
