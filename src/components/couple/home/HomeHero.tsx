/**
 * HomeHero — 둘의 홈 맨 위(시안 mock-crayon: «지우 ♥ 도윤» · 큰 손글씨 «312일» · «2026. 2. 11.부터»).
 *
 *   - 상대가 아직 없으면 이름 자리에 «?»(코랄)와 «부르기» 버튼 하나
 *   - 상대가 둘 이상이면 이름 줄을 눌러 상대를 바꾼다(옆에 작은 화살표)
 *   - 사귄 날을 아직 안 정했으면 큰 숫자 자리에 «사귄 날 정하기» 버튼 하나
 * 글자는 이름·숫자·날짜 세 가지뿐(LEAD 12-20 «글은 적게»).
 */
import { Ionicons } from '@expo/vector-icons';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { HeartMark } from '@/components/couple/CoupleArt';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { daysTogether, formatDay } from '@/lib/coupleDays';
import { StartedOnPicker } from './StartedOnPicker';

export interface HomeHeroProps {
  myName: string;
  /** 상대 이름 — 아직 안 들어왔으면 null */
  partnerName: string | null;
  /** 사귄 날 'YYYY-MM-DD' — 아직 안 정했으면 null */
  startedOn: string | null;
  savingDate: boolean;
  onPickDate: (value: string) => void;
  /** otherApp = 카톡 카드 대신 폰 공유 창 */
  onCall: (otherApp?: boolean) => void;
  /** 상대 바꾸기 — 상대가 둘 이상일 때만 준다 */
  onSwitch?: (() => void) | undefined;
}

export function HomeHero({ myName, partnerName, startedOn, savingDate, onPickDate, onCall, onSwitch }: HomeHeroProps) {
  const { t, i18n } = useTranslation();
  const count = startedOn ? daysTogether(startedOn) : null;

  const names = (
    <>
      <Text style={styles.name} numberOfLines={1}>{myName}</Text>
      <HeartMark size={16} />
      <Text style={[styles.name, partnerName == null && styles.unknown]} numberOfLines={1}>{partnerName ?? '?'}</Text>
    </>
  );

  return (
    <View style={styles.wrap}>
      {onSwitch ? (
        <Pressable
          onPress={onSwitch}
          hitSlop={12}
          style={({ pressed }) => [styles.names, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={`${t('couple.partners')}, ${partnerName ?? ''}`}
          testID="couple-home-switch"
        >
          {names}
          <Ionicons name="chevron-down" size={16} color={CRAYON.inkSub} />
        </Pressable>
      ) : (
        <View style={styles.names} accessibilityRole="header">{names}</View>
      )}

      {count != null && startedOn ? (
        <>
          <Text style={styles.count} testID="couple-home-days">{t('couple.day_count', { count })}</Text>
          <Text style={styles.since}>{t('couple.h_since', { date: formatDay(startedOn, i18n.language) })}</Text>
        </>
      ) : (
        <View style={styles.pick}>
          <StartedOnPicker value={startedOn} saving={savingDate} onPick={onPickDate} />
        </View>
      )}

      {partnerName == null && (
        <View style={styles.call}>
          <CrayonButton label={t('couple.call')} onPress={() => onCall()} testID="couple-home-call" />
          {/* 웹의 «부르기»는 이미 공유 창·복사라 따로 두지 않는다 */}
          {Platform.OS !== 'web' && (
            <Pressable onPress={() => onCall(true)} hitSlop={10} style={styles.other} accessibilityRole="button" testID="couple-home-call-other">
              <Text style={styles.otherText}>{t('couple.call_other')}</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center', paddingTop: 16, paddingBottom: 8 },
  names: { flexDirection: 'row', alignItems: 'center', gap: 8, maxWidth: '100%' },
  name: { fontSize: 16, color: CRAYON.inkSub, flexShrink: 1 },
  pressed: { opacity: 0.6 },
  unknown: { color: CRAYON.coral, fontWeight: '700' },
  count: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 64, lineHeight: 80, color: CRAYON.ink, marginTop: 4 },
  since: { fontSize: 13, color: CRAYON.inkSub },
  pick: { width: '100%', marginTop: 18 },
  call: { width: '75%', marginTop: 16 },
  other: { alignSelf: 'center', paddingVertical: 8 },
  otherText: { fontSize: 13, color: CRAYON.inkSub, textDecorationLine: 'underline' },
});
