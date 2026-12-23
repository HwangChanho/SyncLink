/**
 * LocationIntro — 위치 공유를 켜기 전 안내와 동의(시안 mock-loc ①).
 *
 * 그림 → 제목 → 그림 칸 셋 → 고지 한 문장 → 동의 두 줄 → 켜기.
 * 🔴 고지 문장과 동의 두 줄은 줄이지 않는다:
 *   - 고지 = 스토어 정책(권한 창보다 먼저, 앱을 닫아도 모은다는 말이 있어야 한다)
 *   - 동의 = 위치정보법. «모아서 알림»은 약관 동의와 따로 받아야 하고, 안 고르면 보낼 때마다 알린다
 */
import { useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonPerk, CrayonPerks, PERK_FILL } from '@/components/couple/CrayonPerk';
import { CrayonScreen } from '@/components/couple/CrayonScreen';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { DEMO_LOCATION } from '@/lib/coupleDemo';
import { logError } from '@/lib/errorLogger';
import { turnOnLocation } from '@/lib/locationShare';
import { LOCATION_TERMS } from '@/services/coupleLocationService';
import { CoupleMap } from './CoupleMap';

type LocationIntroProps = {
  myName: string;
  partnerName: string;
  onBack?: (() => void) | undefined;
} & (
  /** 둘이 연결됨 — 동의하고 켠다. onDone = 켜졌다 */
  | { spaceId: string; onDone: () => void; onCall?: undefined }
  /** 아직 혼자 — 켜기 대신 «부르기» */
  | { onCall: () => void; spaceId?: undefined; onDone?: undefined }
);

export function LocationIntro({ spaceId, myName, partnerName, onBack, onDone, onCall }: LocationIntroProps) {
  const { t } = useTranslation();
  const [terms, setTerms] = useState(false);
  const [digest, setDigest] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<'denied' | 'failed' | null>(null);

  const turnOn = async () => {
    if (!spaceId) return;
    setBusy(true);
    setProblem(null);
    try {
      if (await turnOnLocation(spaceId, partnerName, digest)) onDone();
      else setProblem('denied');
    } catch (error) {
      logError({ context: 'location.turn_on', error });
      setProblem('failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <CrayonScreen title={t('couple.loc_title')} onBack={onBack} testID="couple-location-intro">
      <CrayonBox seed={81} style={styles.mapBox}>
        <View style={styles.map}>
          <CoupleMap me={DEMO_LOCATION.mine.point} partner={DEMO_LOCATION.partner.point} myName={myName} partnerName={partnerName} pin={56} />
        </View>
      </CrayonBox>
      <Text style={styles.title}>{t('couple.loc_intro')}</Text>
      <CrayonPerks>
        <CrayonPerk seed={82} fill={PERK_FILL.pink} label={t('couple.loc_perk_only', { name: partnerName })} icon="lock-closed-outline" />
        <CrayonPerk seed={83} fill={PERK_FILL.sky} label={t('couple.loc_perk_closed')} icon="phone-portrait-outline" />
        <CrayonPerk seed={84} fill={PERK_FILL.butter} label={t('couple.loc_perk_pause')} icon="pause-outline" />
      </CrayonPerks>
      <Text style={styles.disclosure}>{t('couple.loc_disclosure')}</Text>
      {onCall ? (
        <>
          <Text style={styles.disclosure}>{t('couple.loc_alone')}</Text>
          <CrayonButton label={t('couple.call')} onPress={onCall} testID="couple-location-call" />
        </>
      ) : Platform.OS === 'web' ? (
        <Text style={styles.title}>{t('couple.loc_app_only')}</Text>
      ) : (
        <>
          <View>
            <Agree label={t('couple.loc_agree_terms')} on={terms} onToggle={() => setTerms((v) => !v)} testID="couple-location-terms">
              <Pressable onPress={() => { void Linking.openURL(LOCATION_TERMS.url); }} hitSlop={10} accessibilityRole="link">
                <Text style={styles.view}>{t('couple.loc_view')}</Text>
              </Pressable>
            </Agree>
            <Agree label={t('couple.loc_agree_digest')} on={digest} onToggle={() => setDigest((v) => !v)} testID="couple-location-digest" />
          </View>
          <CrayonButton label={t('couple.loc_turn_on')} disabled={!terms} loading={busy} onPress={() => { void turnOn(); }} testID="couple-location-on" />
          {problem === 'failed' && <Text style={styles.notice}>{t('couple.err_unknown')}</Text>}
          {problem === 'denied' && (
            <Pressable onPress={() => { void Linking.openSettings(); }} accessibilityRole="button">
              <Text style={styles.notice}>{t('couple.loc_denied')} · <Text style={styles.link}>{t('couple.loc_settings')}</Text></Text>
            </Pressable>
          )}
        </>
      )}
    </CrayonScreen>
  );
}

/** 동의 한 줄 — 네모와 글 전체가 누름 자리 */
function Agree({ label, on, onToggle, testID, children }: {
  label: string; on: boolean; onToggle: () => void; testID: string; children?: React.ReactNode;
}) {
  return (
    <View style={styles.agree}>
      <Pressable onPress={onToggle} style={styles.agreePress} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label} testID={testID}>
        <Ionicons name={on ? 'checkbox' : 'square-outline'} size={24} color={on ? CRAYON.coral : CRAYON.ink} />
        <Text style={styles.agreeText}>{label}</Text>
      </Pressable>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  mapBox: { padding: 4 },
  map: { height: 180, borderRadius: 18, overflow: 'hidden' },
  title: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 28, lineHeight: 36, color: CRAYON.ink, textAlign: 'center' },
  disclosure: { fontSize: 13, lineHeight: 20, color: CRAYON.inkSub, textAlign: 'center' },
  agree: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  agreePress: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  agreeText: { flex: 1, fontSize: 14, lineHeight: 20, color: CRAYON.ink },
  view: { fontSize: 14, color: CRAYON.inkSub, textDecorationLine: 'underline' },
  notice: { fontSize: 14, color: CRAYON.danger, textAlign: 'center' },
  link: { textDecorationLine: 'underline', color: CRAYON.danger },
});
