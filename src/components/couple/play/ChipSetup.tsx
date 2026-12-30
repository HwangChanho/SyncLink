/** ChipSetup — 칩 테이블을 시작하기 전: 몇 명·이름·시작 칩·블라인드 */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text, TextInput } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonChip } from '@/components/couple/CrayonChip';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { blindChoices, MAX_PLAYERS, MIN_PLAYERS } from '@/lib/chipTable';

/** 고를 수 있는 시작 칩 */
const STACKS = [200, 1000, 2000, 10000] as const;

export interface ChipSetupProps {
  /** 앞의 두 자리에 미리 적어 둘 이름 */
  pair: readonly [string, string];
  onStart: (names: string[], startStack: number, bigBlind: number) => void;
}

export function ChipSetup({ pair, onStart }: ChipSetupProps) {
  const { t } = useTranslation();
  const [count, setCount] = useState(2);
  /** 고쳐 적은 이름(자리 번호 → 글). 비우면 기본 이름 */
  const [typed, setTyped] = useState<Record<number, string>>({});
  const [stack, setStack] = useState<number>(1000);
  /** 블라인드는 시작 칩에 따라 값이 달라지므로 몇 번째인지로 기억한다 */
  const [blind, setBlind] = useState(1);
  const basic = (i: number) => pair[i] ?? t('couple.pl_c_player', { n: i + 1 });
  const seats = Array.from({ length: count }, (_, i) => i);

  return (
    <>
      <View style={styles.count}>
        <Step label="−" name={t('couple.pl_c_fewer')} onPress={() => setCount(count - 1)} disabled={count <= MIN_PLAYERS} testID="chip-fewer" />
        <Text style={styles.big} testID="chip-count">{t('couple.pl_c_people', { n: count })}</Text>
        <Step label="+" name={t('couple.pl_c_more')} onPress={() => setCount(count + 1)} disabled={count >= MAX_PLAYERS} testID="chip-more" />
      </View>
      <View style={styles.names}>
        {seats.map((i) => (
          <CrayonBox key={i} seed={90 + i} radius={16} style={styles.nameBox}>
            <TextInput
              value={typed[i] ?? ''}
              onChangeText={(v) => setTyped({ ...typed, [i]: v })}
              placeholder={basic(i)}
              placeholderTextColor={CRAYON.inkSub}
              maxLength={10}
              style={styles.name}
              accessibilityLabel={t('couple.pl_c_player', { n: i + 1 })}
              testID={`chip-name-${i}`}
            />
          </CrayonBox>
        ))}
      </View>
      <Text style={styles.label}>{t('couple.pl_c_stack')}</Text>
      <View style={styles.chips}>
        {STACKS.map((n) => <CrayonChip key={n} label={n.toLocaleString()} on={stack === n} onPress={() => setStack(n)} testID={`chip-start-${n}`} />)}
      </View>
      <Text style={styles.label}>{t('couple.pl_c_blind')}</Text>
      <View style={styles.chips}>
        {blindChoices(stack).map((n, i) => (
          <CrayonChip key={i} label={n === 0 ? t('couple.pl_c_no_blind') : `${n / 2} / ${n}`} on={blind === i} onPress={() => setBlind(i)} testID={`chip-blind-${i}`} />
        ))}
      </View>
      <Text style={styles.note}>{t('couple.pl_c_note')}</Text>
      <CrayonButton
        label={t('couple.pl_start')}
        onPress={() => onStart(seats.map((i) => typed[i]?.trim() || basic(i)), stack, blindChoices(stack)[blind] ?? 0)}
        testID="chip-start"
      />
    </>
  );
}

/** 사람 수 −/+ */
function Step({ label, name, onPress, disabled, testID }: { label: string; name: string; onPress: () => void; disabled: boolean; testID: string }) {
  return (
    <Pressable onPress={onPress} disabled={disabled} style={({ pressed }) => [styles.step, (disabled || pressed) && styles.dim]} accessibilityRole="button" accessibilityLabel={name} testID={testID}>
      <Text style={styles.big}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  count: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 20 },
  step: { width: 52, height: 52, borderRadius: 26, borderWidth: 2, borderColor: CRAYON.ink, alignItems: 'center', justifyContent: 'center', backgroundColor: CRAYON.card },
  dim: { opacity: 0.4 },
  big: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 30, color: CRAYON.ink },
  names: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  nameBox: { flexBasis: '45%', flexGrow: 1 },
  name: { height: 48, paddingHorizontal: 14, fontSize: 16, color: CRAYON.ink },
  label: { fontSize: 15, fontWeight: '700', color: CRAYON.ink, marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  note: { fontSize: 13, lineHeight: 19, color: CRAYON.inkSub },
});
