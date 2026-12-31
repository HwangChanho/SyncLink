/**
 * MoodRow — 홈 머리 아래 «마음 날씨» 두 자리(내 것 · 상대 것)와 고르는 시트. 가운데는 상대 «부르기»(12-31 LEAD).
 *
 *   - 내 자리(왼쪽)를 누르면 그림 여섯 개가 올라오고, 하나를 누르면 바로 전해지고 닫힌다(두 번 누름)
 *   - 아직 고르지 않았으면 코랄 점선 동그라미에 +, 상대가 비어 있으면 회색 점선 동그라미
 *   - «부르기»는 한 번 누르면 바로 간다. 다시 부를 때까지 남은 초를 동그라미 안에 센다
 *   - 고른 마음을 다시 열면 맨 아래 «지우기»가 보인다
 */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonSheet } from '@/components/couple/CrayonSheet';
import { CRAYON } from '@/constants/coupleTheme';
import { MOODS, type Mood } from '@/lib/coupleMood';
import { MoodArt } from './MoodArt';

export interface MoodRowProps {
  myName: string;
  partnerName: string;
  mine: Mood | null;
  partner: Mood | null;
  /** 고르기(null = 지우기) */
  onPick: (mood: Mood | null) => void;
  /** 상대 부르기(112) */
  onCall: () => void;
  /** 다시 부를 때까지 남은 초. 0 이면 부를 수 있다 */
  callLeft: number;
  /** 둘러보기 예시 — 시트 대신 로그인 안내를 연다 */
  onPrompt?: (() => void) | undefined;
}

export function MoodRow({ myName, partnerName, mine, partner, onPick, onCall, callLeft, onPrompt }: MoodRowProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  /** 고르면 시트부터 닫는다 — 저장은 뒤에서 */
  const pick = (mood: Mood | null) => { setOpen(false); onPick(mood); };
  const myLabel = mine ? t(`couple.mood_${mine}`) : t('couple.mood_ask');
  const called = callLeft > 0;
  const partnerLabel = partner ? t(`couple.mood_${partner}`) : '';

  return (
    <View style={styles.row}>
      <Pressable
        onPress={onPrompt ?? (() => setOpen(true))}
        style={({ pressed }) => [styles.seat, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`${myName}, ${myLabel}`}
        testID="couple-mood-mine"
      >
        <View style={[styles.circle, !mine && styles.empty]}>
          {mine ? <MoodArt mood={mine} /> : <Ionicons name="add" size={24} color={CRAYON.coral} />}
        </View>
        <Text style={styles.label} numberOfLines={1}>{myLabel}</Text>
      </Pressable>
      <Pressable
        onPress={onPrompt ?? onCall}
        disabled={called}
        style={({ pressed }) => [styles.seat, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={called ? t('couple.call_partner_sent') : t('couple.call_a11y', { name: partnerName })}
        accessibilityState={{ disabled: called }}
        testID="couple-call-partner"
      >
        <View style={[styles.circle, called ? styles.blank : styles.call]}>
          {called ? <Text style={styles.left}>{callLeft}</Text> : <Ionicons name="hand-left-outline" size={28} color={CRAYON.ink} />}
        </View>
        <Text style={styles.label} numberOfLines={1}>{t(called ? 'couple.call_partner_sent' : 'couple.call_partner')}</Text>
      </Pressable>
      <View style={styles.seat} accessible accessibilityLabel={`${partnerName}, ${partnerLabel || t('couple.mood_none')}`} testID="couple-mood-partner">
        <View style={[styles.circle, !partner && styles.blank]}>
          {partner && <MoodArt mood={partner} />}
        </View>
        <Text style={styles.label} numberOfLines={1}>{partnerLabel || partnerName}</Text>
      </View>

      <CrayonSheet visible={open} onClose={() => setOpen(false)} testID="couple-mood-sheet">
        <Text style={styles.head} accessibilityRole="header">{t('couple.mood_ask')}</Text>
        <View style={styles.grid}>
          {MOODS.map((m) => (
            <Pressable
              key={m}
              onPress={() => pick(m)}
              style={({ pressed }) => [styles.option, m === mine && styles.chosen, pressed && styles.pressed]}
              accessibilityRole="button"
              accessibilityState={{ selected: m === mine }}
              accessibilityLabel={t(`couple.mood_${m}`)}
              testID={`couple-mood-${m}`}
            >
              <MoodArt mood={m} size={52} />
              <Text style={styles.optionText} numberOfLines={1}>{t(`couple.mood_${m}`)}</Text>
            </Pressable>
          ))}
        </View>
        {mine && (
          <Pressable onPress={() => pick(null)} hitSlop={10} style={styles.clear} accessibilityRole="button" testID="couple-mood-clear">
            <Text style={styles.clearText}>{t('couple.p_delete')}</Text>
          </Pressable>
        )}
      </CrayonSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  seat: { flex: 1, maxWidth: 112, alignItems: 'center', gap: 6 },
  circle: {
    width: 60, height: 60, borderRadius: 30, alignItems: 'center', justifyContent: 'center',
    backgroundColor: CRAYON.card, borderWidth: 2, borderColor: CRAYON.ink,
  },
  empty: { borderColor: CRAYON.coral, borderStyle: 'dashed', backgroundColor: 'transparent' },
  blank: { borderColor: CRAYON.divider, borderStyle: 'dashed', backgroundColor: 'transparent' },
  call: { backgroundColor: CRAYON.highlight },
  left: { fontSize: 20, fontWeight: '700', color: CRAYON.inkSub, fontVariant: ['tabular-nums'] },
  label: { fontSize: 13, color: CRAYON.inkSub, maxWidth: '100%' },
  pressed: { opacity: 0.6 },
  head: { fontSize: 17, fontWeight: '700', color: CRAYON.ink, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 8 },
  option: { width: '33.333%', alignItems: 'center', gap: 6, paddingVertical: 14, borderRadius: 18 },
  chosen: { backgroundColor: CRAYON.highlight },
  optionText: { fontSize: 14, color: CRAYON.ink },
  clear: { alignSelf: 'center', paddingVertical: 8 },
  clearText: { fontSize: 14, color: CRAYON.inkSub, textDecorationLine: 'underline' },
});
