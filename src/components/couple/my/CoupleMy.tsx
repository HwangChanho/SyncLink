/**
 * CoupleMy — 2.0 마이 화면(시안 docs/design/couple-2.0/mock-my.png ①, 크레용 다이어리).
 *
 * 위에서부터:
 *   1. 제목 한 줄
 *   2. 두 사람 동그라미(나 = 버터 · 상대 = 하늘, 사이에 하트) + «2026. 2. 11.부터 · 312일째»
 *      - 내 동그라미를 누르면 «내 이름» 한 줄 시트(상대에게 보이는 이름)
 *   3. 카드: 사귄 날(누르면 날짜 고르기)
 *   4. Pro 카드(버터색): Free → 결제 화면 · Pro → 스토어 구독 관리(Apple 3.1.2 — 앱 안에 관리 진입 필수)
 *   5. 카드: 알림 · 언어 · 문의하기
 *   6. 카드: 계정(로그아웃·탈퇴 — 스토어 필수) · 앱 잠금(앱만) · 국가
 *   7. 아래 작은 글: 별점 남기기 · 오픈소스 라이선스 · 앱 버전
 *
 * 시안에 있지만 아직 안 넣은 줄(보고에 적음): 기념일(관리 화면 없음) · 위치 공유(2.0 위치 단계) ·
 *   연결 관리(연결 끊기 흐름 미구현) · «상대 덕분에 Pro»(Pro 공유 앱 쪽 미연결 — 지금은 내 플랜만 본다).
 * 옛 마이(사진 올리기·이름 자동 저장·다크 모드 토글·분류·노트·운동 통계)는 12-21 에 빠졌다 — git 기록에 있다.
 */
import { useState, useCallback } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import Constants from 'expo-constants';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonInputSheet } from '@/components/couple/CrayonInputSheet';
import { StartedOnPicker } from '@/components/couple/home/StartedOnPicker';
import { DevDashboard } from '@/components/DevDashboard';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { daysTogether, formatDotDate } from '@/lib/coupleDays';
import { logError } from '@/lib/errorLogger';
import * as authService from '@/services/authService';
import * as coupleService from '@/services/coupleService';
import type { CoupleSummary } from '@/services/coupleService';
import { manageSubscriptions } from '@/services/purchaseService';
import { getStoreUrl, openStoreListing } from '@/services/storeReviewService';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';
import { useSubscriptionStore } from '@/stores/subscriptionStore';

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
  const setUser = useAuthStore((s) => s.setUser);
  const plan = useSubscriptionStore((s) => s.plan);
  const refreshCouple = useCoupleStore((s) => s.refresh);

  const [nameOpen, setNameOpen] = useState(false);
  const [savingDate, setSavingDate] = useState(false);
  /** 저장 실패 한 줄(사귄 날) */
  const [notice, setNotice] = useState<string | null>(null);

  // ── 내 이름 저장 — 성공하면 store 의 내 정보도 바꿔 홈·질문 화면에 바로 반영 ──────────────
  const saveName = useCallback(async (nickname: string): Promise<boolean> => {
    try {
      const updated = await authService.updateProfile({ nickname });
      setUser(updated);
      return true;
    } catch (error) {
      logError({ context: 'couple.my.nickname', error });
      return false;
    }
  }, [setUser]);

  // ── 사귄 날 저장 — 홈과 같은 흐름(저장 → 커플 다시 읽기) ───────────────────────────────
  const pickDate = useCallback(async (value: string) => {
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
  }, [couple.spaceId, refreshCouple, t]);

  // ── Pro 카드 누름: Free → 결제 화면 · Pro → 스토어 구독 관리 ────────────────────────────
  const openPro = useCallback(() => {
    if (plan === 'pro') {
      manageSubscriptions().catch((error: unknown) => logError({ context: 'manageSubscriptions', error }));
    } else {
      router.push('/subscription/paywall');
    }
  }, [plan]);

  const days = couple.startedOn ? daysTogether(couple.startedOn) : null;
  const sinceLine = couple.startedOn
    ? `${t('couple.h_since', { date: formatDotDate(couple.startedOn) })}${days != null ? ` · ${t('couple.day_count', { count: days })}` : ''}`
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
            <Seat name={myName} fill={CRAYON.butter} />
          </Pressable>
          <Ionicons name="heart" size={18} color={CRAYON.coral} />
          <Seat name={couple.partner?.nickname ?? null} fill={CRAYON.sky} />
        </View>
        {sinceLine && <Text style={styles.since} testID="couple-my-since">{sinceLine}</Text>}

        {/* 사귄 날 */}
        <CrayonBox seed={41} style={styles.card}>
          <StartedOnPicker value={couple.startedOn} saving={savingDate} onPick={(v) => { void pickDate(v); }} testID="couple-my-started-on">
            <Row
              label={t('couple.my_started_on')}
              value={couple.startedOn ? formatDotDate(couple.startedOn) : t('couple.my_set')}
              last
            />
          </StartedOnPicker>
        </CrayonBox>
        {notice && <Text style={styles.notice}>{notice}</Text>}

        {/* Pro — 한 명이 결제하면 둘 다 */}
        <CrayonBox seed={43} fill={PRO_FILL} style={styles.card}>
          <Row
            label="Pro"
            sub={plan === 'pro' ? undefined : t('couple.my_pro_free_sub')}
            value={plan === 'pro' ? t('couple.my_pro_active') : undefined}
            onPress={openPro}
            testID="couple-my-pro"
            last
          />
        </CrayonBox>

        {/* 알림 · 언어 · 문의하기 */}
        <CrayonBox seed={47} style={styles.card}>
          <Row label={t('couple.my_notifications')} onPress={() => router.push('/settings/notifications')} testID="couple-my-notifications" />
          <Row label={t('couple.my_language')} value={LANGUAGE_NAME[lang] ?? lang} onPress={() => router.push('/settings/language')} testID="couple-my-language" />
          <Row label={t('couple.my_support')} onPress={() => router.push('/settings/support')} testID="couple-my-support" last />
        </CrayonBox>

        {/* 계정 · 앱 잠금(앱만 — 브라우저엔 생체 인증이 없다) · 국가 */}
        <CrayonBox seed={53} style={styles.card}>
          <Row label={t('couple.my_account')} onPress={() => router.push('/settings/account')} testID="couple-my-account" />
          {Platform.OS !== 'web' && (
            <Row label={t('couple.my_app_lock')} onPress={() => router.push('/settings/app-lock')} testID="couple-my-app-lock" />
          )}
          <Row label={t('couple.my_country')} onPress={() => router.push('/settings/country')} testID="couple-my-country" last />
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

        {/* 개발 빌드에서만 — AI 비용 계기판 */}
        {process.env.EXPO_PUBLIC_APP_ENV === 'development' && <DevDashboard />}
      </ScrollView>

      <CrayonInputSheet
        visible={nameOpen}
        title={t('couple.my_name')}
        placeholder={t('couple.my_name_placeholder')}
        initialValue={myName}
        maxLength={20}
        onClose={() => setNameOpen(false)}
        onSave={saveName}
        testID="couple-my-name-sheet"
        inputTestID="couple-my-name-input"
        saveTestID="couple-my-name-save"
      />
    </SafeAreaView>
  );
}

/** Pro 카드 바탕 — 시안의 옅은 버터색 */
const PRO_FILL = '#FFF4D2';

/**
 * Seat — 사람 동그라미 하나(이름이 안에). 상대가 아직 없으면 점선 빈 동그라미.
 * @param name - 보일 이름(null = 아직 없음)
 * @param fill - 동그라미 색
 */
function Seat({ name, fill }: { name: string | null; fill: string }) {
  if (name === null) return <View style={[styles.seat, styles.seatEmpty]} />;
  return (
    <View style={[styles.seat, { backgroundColor: fill }]}>
      {/* 동그라미가 작아 긴 이름은 두 줄까지(그 뒤는 …) */}
      <Text style={styles.seatName} numberOfLines={2}>{name}</Text>
    </View>
  );
}

interface RowProps {
  label: string;
  /** 이름 아래 작은 글(선택) */
  sub?: string | undefined;
  /** 오른쪽 값(선택) */
  value?: string | undefined;
  /** 누름 — 없으면 겉모습만(부모가 누름을 맡을 때 · 웹 날짜 입력칸 겹침) */
  onPress?: (() => void) | undefined;
  /** 카드 마지막 줄이면 아래 점선을 안 긋는다 */
  last?: boolean | undefined;
  testID?: string | undefined;
}

/** Row — 카드 안 한 줄: 이름(·작은 글) … 값 › */
function Row({ label, sub, value, onPress, last, testID }: RowProps) {
  const body = (
    <View style={[styles.row, !last && styles.rowDivider]}>
      <View style={styles.rowText}>
        <Text style={styles.rowLabel}>{label}</Text>
        {sub && <Text style={styles.rowSub}>{sub}</Text>}
      </View>
      {value && <Text style={styles.rowValue}>{value}</Text>}
      <Text style={styles.chevron}>›</Text>
    </View>
  );
  if (!onPress) return body;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" testID={testID}>
      {({ pressed }) => <View style={pressed && styles.pressed}>{body}</View>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CRAYON.paper },
  column: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 20, paddingBottom: 32, gap: 14 },
  title: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 28, color: CRAYON.ink, paddingTop: 12 },
  people: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 18, paddingTop: 4 },
  seat: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  seatEmpty: { borderWidth: 2, borderStyle: 'dashed', borderColor: CRAYON.inkSub },
  seatName: { fontSize: 13, lineHeight: 16, color: CRAYON.ink, textAlign: 'center' },
  since: { textAlign: 'center', fontSize: 13, color: CRAYON.inkSub, marginTop: -4 },
  card: { paddingHorizontal: 16, paddingVertical: 2 },
  row: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingVertical: 10, gap: 8 },
  rowDivider: { borderBottomWidth: 1, borderStyle: 'dashed', borderBottomColor: CRAYON.divider },
  rowText: { flex: 1, gap: 2 },
  rowLabel: { fontSize: 16, color: CRAYON.ink },
  rowSub: { fontSize: 12, color: CRAYON.inkSub },
  rowValue: { fontSize: 14, color: CRAYON.inkSub },
  chevron: { fontSize: 18, color: CRAYON.inkSub },
  pressed: { opacity: 0.6 },
  notice: { fontSize: 13, color: CRAYON.danger, textAlign: 'center' },
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 14, paddingTop: 4 },
  footerLink: { fontSize: 12, color: CRAYON.inkSub, textDecorationLine: 'underline' },
  footerText: { fontSize: 12, color: CRAYON.inkSub },
});
