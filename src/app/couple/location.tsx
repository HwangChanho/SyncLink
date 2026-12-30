/**
 * 둘의 위치(2.0 단계 L · 시안 docs/design/couple-2.0/mock-loc.png).
 *
 * 누군가 켰으면 지도, 아무도 안 켰으면(또는 «나도 켜기») 켜기 전 안내.
 *   지도 화면 = 꽉 찬 진짜 지도(확대·축소) + 아래 종이: «우리 사이 3.2km» · 상대 줄(지역 이름·몇 분 전 → 지도 앱) · 내 줄(→ 보낸 내역) · 단추 둘
 * 한 명만 켜도 상대에게 보인다. 내가 멈춘 것은 상대에게 알리지 않는다(LEAD 12-20).
 */
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { GoHome } from '@/components/common/GoHome';
import { Text } from '@/components/common/AppText';
import { CoupleRetry } from '@/components/couple/CoupleRetry';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonRow } from '@/components/couple/CrayonRow';
import { CoupleMap } from '@/components/couple/location/CoupleMap';
import { LiveMap } from '@/components/couple/location/LiveMap';
import { LocationIntro } from '@/components/couple/location/LocationIntro';
import { PauseSheet } from '@/components/couple/location/PauseSheet';
import { TermsNotice } from '@/components/couple/location/TermsNotice';
import { showAlert } from '@/lib/webAlert';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { useCoupleLocation, type CoupleLocation } from '@/hooks/useCoupleLocation';
import { useCoupleCall } from '@/hooks/useCoupleCall';
import { useLocationTitle } from '@/hooks/useLocationTitle';
import { agoText, isPaused, PAUSED_BY_HAND, type SharedPoint } from '@/lib/coupleLocation';
import { logError } from '@/lib/errorLogger';
import { nextTermsStarted } from '@/lib/locationTerms';
import { pauseLocation, resumeLocation, turnOffLocation } from '@/lib/locationShare';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';
import { withWait } from '@/stores/waitStore';

const goBack = () => { if (router.canGoBack()) router.back(); else router.replace('/(tabs)'); };

export default function CoupleLocationScreen() {
  const { t } = useTranslation();
  const couple = useCoupleStore((s) => s.couple);
  const state = useCoupleStore((s) => s.state);
  const refresh = useCoupleStore((s) => s.refresh);
  // 알림·주소로 바로 열면 커플을 아직 안 읽었을 수 있다
  useEffect(() => { if (state === 'idle') void refresh(); }, [state, refresh]);

  if (couple?.partner) {
    return <LocationView key={couple.spaceId} spaceId={couple.spaceId} partnerName={couple.partner.nickname || t('couple.q_partner_default')} />;
  }
  if (couple) return <AloneIntro />;
  if (state === 'error') return <CoupleRetry />;
  return state === 'ready' ? <GoHome /> : <View style={styles.wait}><ActivityIndicator color={CRAYON.coral} /></View>;
}

/** 아직 혼자 — 무엇인지 보여 주고 상대를 부르게 한다(켜는 것은 둘이 된 뒤) */
function AloneIntro() {
  const { t } = useTranslation();
  const myName = useAuthStore((s) => s.user?.nickname) || t('couple.me');
  const call = useCoupleCall();
  return <LocationIntro myName={myName} partnerName={t('couple.q_partner_default')} onBack={goBack} onCall={() => { void call(); }} />;
}

function LocationView({ spaceId, partnerName }: { spaceId: string; partnerName: string }) {
  const { t } = useTranslation();
  const myName = useAuthStore((s) => s.user?.nickname) || t('couple.me');
  const { value, failed, reload } = useCoupleLocation(spaceId);
  const [intro, setIntro] = useState(false);

  if (!value) {
    return (
      <View style={styles.wait}>
        {failed
          ? <CrayonButton label={t('common.retry')} variant="secondary" onPress={() => { void reload(); }} />
          : <ActivityIndicator color={CRAYON.coral} />}
      </View>
    );
  }
  if (intro || (!value.mine && !value.partner)) {
    return (
      <LocationIntro
        spaceId={spaceId}
        myName={myName}
        partnerName={partnerName}
        onBack={intro ? () => setIntro(false) : goBack}
        onDone={() => { setIntro(false); void reload(); }}
      />
    );
  }
  return <MapView spaceId={spaceId} value={value} myName={myName} partnerName={partnerName} onTurnOn={() => setIntro(true)} reload={reload} />;
}

/** 지역 이름(«마포구 서교동») — 휴대폰 기능이라 웹에는 없다. 못 찾으면 null */
function usePlaceName(point: SharedPoint | null): string | null {
  const [name, setName] = useState<string | null>(null);
  const lat = point?.lat;
  const lng = point?.lng;
  useEffect(() => {
    if (Platform.OS === 'web' || lat === undefined || lng === undefined) return undefined;
    let alive = true;
    Location.reverseGeocodeAsync({ latitude: lat, longitude: lng })
      .then(([a]) => { if (alive) setName([a?.city, a?.district].filter(Boolean).join(' ') || a?.region || null); })
      .catch(() => { if (alive) setName(null); });
    return () => { alive = false; };
  }, [lat, lng]);
  return name;
}

/** 휴대폰의 지도 앱(웹은 새 창)으로 그 자리를 연다 */
function openMaps({ lat, lng }: SharedPoint): void {
  const at = `${lat},${lng}`;
  void Linking.openURL(Platform.select({
    ios: `https://maps.apple.com/?q=${at}`,
    android: `geo:${at}?q=${at}`,
    default: `https://www.google.com/maps/search/?api=1&query=${at}`,
  }));
}

function MapView({ spaceId, value, myName, partnerName, onTurnOn, reload }: {
  spaceId: string; value: CoupleLocation; myName: string; partnerName: string; onTurnOn: () => void; reload: () => Promise<void>;
}) {
  const { t, i18n } = useTranslation();
  const { mine, partner, device, now } = value;
  const title = useLocationTitle(mine, partner, partnerName);
  const place = usePlaceName(partner?.point ?? null);
  const [sheet, setSheet] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const paused = device !== null && isPaused(device.pausedUntil, now);

  /** 멈추기·다시 켜기·끄기 — 끝나면 다시 읽는다 */
  const act = useCallback((work: () => Promise<void>) => withWait(async () => {
    setSheet(false);
    setBusy(true);
    setFailed(false);
    try {
      await work();
    } catch (error) {
      logError({ context: 'location.act', error });
      setFailed(true);
    }
    await reload();
    setBusy(false);
  }), [reload]);

  /** 끄기 — 위치와 보낸 내역이 지워지므로 한 번 묻는다 */
  const confirmOff = () => showAlert(t('couple.loc_off'), t('couple.loc_off_sub'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('couple.loc_off'), style: 'destructive', onPress: () => { void act(() => turnOffLocation(spaceId)); } },
  ]);

  const ago = partner?.point ? agoText(partner.point.at, now) : null;
  const partnerValue = ago ? t(`couple.${ago.key}`, { n: ago.n }) : t(partner ? 'couple.loc_finding' : 'couple.loc_partner_off');
  const myAgo = mine?.point ? agoText(mine.point.at, now) : null;
  const myValue = !mine ? t('couple.loc_me_off')
    : !device ? t('couple.loc_me_other')
      : paused ? (device.pausedUntil === PAUSED_BY_HAND ? t('couple.loc_me_paused')
        : t('couple.loc_me_until', { time: new Intl.DateTimeFormat(i18n.language, { hour: 'numeric', minute: '2-digit' }).format(new Date(device.pausedUntil as number)) }))
        : myAgo ? t(`couple.${myAgo.key}`, { n: myAgo.n }) : t('couple.loc_finding');

  return (
    <View style={styles.screen} testID="couple-location">
      <View style={styles.map}>
        {nextTermsStarted() && (mine?.point || partner?.point)
          ? <LiveMap me={mine?.point ?? null} partner={partner?.point ?? null} myName={myName} partnerName={partnerName} pin={60} />
          : <CoupleMap me={mine?.point ?? null} partner={partner?.point ?? null} myName={myName} partnerName={partnerName} pin={72} />}
        <SafeAreaView edges={['top', 'left']} style={styles.backArea}>
          <Pressable onPress={goBack} style={styles.back} accessibilityRole="button" accessibilityLabel={t('common.back')} testID="couple-location-back">
            <Ionicons name="chevron-back" size={24} color={CRAYON.ink} />
          </Pressable>
        </SafeAreaView>
      </View>
      <SafeAreaView edges={['bottom', 'left', 'right']} style={styles.panel}>
        <View style={styles.column}>
          <Text style={styles.title} accessibilityRole="header" testID="couple-location-title">{title}</Text>
          <View>
            <CrayonRow
              icon={<View style={[styles.dot, { backgroundColor: CRAYON.sky }]} />}
              label={partnerName}
              sub={partner?.point ? (place ?? t('couple.loc_open_map')) : undefined}
              value={partnerValue}
              {...(partner?.point ? { onPress: () => openMaps(partner.point as SharedPoint) } : { right: null })}
              testID="couple-location-partner"
            />
            <CrayonRow
              icon={<View style={[styles.dot, { backgroundColor: CRAYON.butter }]} />}
              label={t('couple.me')}
              sub={mine ? t('couple.loc_history') : undefined}
              value={myValue}
              {...(mine ? { onPress: () => router.push('/couple/location-history') } : { right: null })}
              testID="couple-location-me"
              last
            />
          </View>
          <TermsNotice />
          {failed && <Text style={styles.notice}>{t('couple.err_unknown')}</Text>}
          <View style={styles.buttons}>
            <View style={styles.button}>
              {!mine ? <CrayonButton label={t('couple.loc_me_too')} onPress={onTurnOn} testID="couple-location-me-too" />
                : paused ? <CrayonButton label={t('couple.loc_resume')} loading={busy} onPress={() => { void act(() => resumeLocation(spaceId)); }} testID="couple-location-resume" />
                  : <CrayonButton label={t(device ? 'couple.loc_pause' : 'couple.loc_off')} variant="secondary" loading={busy} onPress={device ? () => setSheet(true) : confirmOff} testID="couple-location-pause-open" />}
            </View>
            <View style={styles.button}>
              <CrayonButton label={t('couple.loc_draw')} variant={!mine || paused ? 'secondary' : 'primary'} onPress={() => router.push('/couple/draw')} testID="couple-location-draw" />
            </View>
          </View>
        </View>
      </SafeAreaView>
      <PauseSheet
        visible={sheet}
        partnerName={partnerName}
        onClose={() => setSheet(false)}
        onPause={(until) => { void act(() => pauseLocation(spaceId, until)); }}
        onTurnOff={confirmOff}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wait: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: CRAYON.paper },
  screen: { flex: 1, backgroundColor: CRAYON.paper },
  map: { flex: 1 },
  backArea: { position: 'absolute', left: 0, top: 0, padding: 12 },
  back: { width: 48, height: 48, borderRadius: 24, backgroundColor: CRAYON.card, alignItems: 'center', justifyContent: 'center' },
  // 지도 위로 둥근 종이가 올라앉는다
  panel: { marginTop: -24, borderTopLeftRadius: 26, borderTopRightRadius: 26, backgroundColor: CRAYON.paper },
  column: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 20, paddingBottom: 20, gap: 12 },
  title: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 30, color: CRAYON.ink },
  dot: { width: 14, height: 14, borderRadius: 7 },
  notice: { fontSize: 13, color: CRAYON.danger, textAlign: 'center' },
  buttons: { flexDirection: 'row', gap: 10 },
  button: { flex: 1 },
});
