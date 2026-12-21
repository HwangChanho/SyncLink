/**
 * ConfirmModal — 말로 넣은 일정 한 건을 저장하기 전에 보여 주는 시트.
 *   제목 · 언제 · 어디 · 반복 → «저장» 한 번. 아래 작은 글 «고치기»(만들기 화면) · «취소».
 *
 * 묻지 않는 것: 공유(늘 둘의 캘린더) · 색(2.0 화면은 색을 «내가/상대»로만 쓴다, 12-21).
 * 반복 일정만 «언제까지»를 고른다(LEAD «연속적인 일정은 데드라인 한 번 되물어보게») — 처음 값 1년.
 * 읽기가 확실하지 않은 칸은 뒤에 코랄 «?» 를 붙인다.
 */
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonSheet } from '@/components/couple/CrayonSheet';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { formatEventWhen } from '@/lib/eventWhen';
import type { Confidence, NLParseResult } from '@/types';

/** 반복 끝 고르기 — 개월 수, null = 계속 */
const UNTIL_MONTHS = [1, 3, 6, 12, null] as const;
type UntilMonths = (typeof UNTIL_MONTHS)[number];

export interface ConfirmModalProps {
  visible: boolean;
  /** 읽은 결과 한 건 */
  result: NLParseResult;
  /** «저장». repeatUntil: 반복이 끝나는 날(null = 계속 또는 반복 아님) */
  onConfirm: (repeatUntil: Date | null) => void;
  /** «고치기» — 읽은 만큼 채운 만들기 화면으로 */
  onEdit: () => void;
  /** «취소»·바깥 누름 */
  onDismiss: () => void;
}

export function ConfirmModal({ visible, result, onConfirm, onEdit, onDismiss }: ConfirmModalProps) {
  const { t, i18n } = useTranslation();
  const { parsed } = result;
  const repeatType = parsed.repeatType?.value ?? 'none';
  const repeats = repeatType !== 'none';

  // 열릴 때마다 처음 값(1년)으로
  const [months, setMonths] = useState<UntilMonths>(12);
  useEffect(() => { if (visible) setMonths(12); }, [visible, result]);

  const save = () => {
    if (!repeats || months === null) { onConfirm(null); return; }
    const until = new Date(parsed.startAt?.value ?? new Date());
    until.setMonth(until.getMonth() + months);
    onConfirm(until);
  };

  /** 반복 한 줄 — 매일·매주·매월·매년, 요일을 골랐으면 «매주 월·수» */
  const repeatLabel = () => {
    if (repeatType === 'custom_weekly') {
      const names = t('time.week_days', { returnObjects: true }) as string[];
      const days = [...(parsed.weeklyDays?.value ?? [])].sort().map((n) => names[n]).filter(Boolean).join('·');
      return `${t('time.weekly')} ${days}`.trim();
    }
    const keys: Record<string, string> = { daily: 'time.daily', weekly: 'time.weekly', monthly: 'time.monthly', yearly: 'time.annual' };
    const key = keys[repeatType];
    return key ? t(key) : repeatType;
  };

  return (
    <CrayonSheet visible={visible} onClose={onDismiss} testID="nl-confirm">
      <Text style={styles.title} numberOfLines={2}>{parsed.title?.value ?? t('event.untitled')}</Text>

      <View style={styles.lines}>
        {parsed.startAt && (
          <Line icon="calendar-outline" text={formatEventWhen(parsed.startAt.value, parsed.endAt?.value ?? null, !!parsed.allDay?.value, i18n.language)} />
        )}
        {parsed.location && <Line icon="location-outline" text={parsed.location.value} confidence={parsed.location.confidence} />}
        {repeats && <Line icon="repeat-outline" text={repeatLabel()} confidence={parsed.repeatType?.confidence} />}
      </View>

      {repeats && (
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={t('nl.until')}>
          {UNTIL_MONTHS.map((m, i) => (
            <Pressable key={String(m)} onPress={() => setMonths(m)} accessibilityRole="radio" accessibilityState={{ selected: months === m }}>
              <CrayonBox seed={111 + i} radius={20} strokeWidth={1.8} roughness={0.6} fill={months === m ? CRAYON.butter : CRAYON.card} style={styles.chip}>
                <Text style={styles.chipText}>
                  {m === null ? t('nl.until_forever') : m === 12 ? t('nl.until_year') : t('nl.until_months', { count: m })}
                </Text>
              </CrayonBox>
            </Pressable>
          ))}
        </View>
      )}

      <CrayonButton label={t('common.save')} onPress={save} testID="nl-confirm-save" />
      <View style={styles.links}>
        <Pressable onPress={onEdit} style={styles.link} accessibilityRole="button" testID="nl-confirm-edit">
          <Text style={styles.linkText}>{t('common.edit')}</Text>
        </Pressable>
        <Pressable onPress={onDismiss} style={styles.link} accessibilityRole="button" testID="nl-confirm-cancel">
          <Text style={styles.linkText}>{t('common.cancel')}</Text>
        </Pressable>
      </View>
    </CrayonSheet>
  );
}

/** 그림 + 글 한 줄. 확실하지 않으면 뒤에 코랄 «?» */
function Line({ icon, text, confidence }: { icon: keyof typeof Ionicons.glyphMap; text: string; confidence?: Confidence | undefined }) {
  const unsure = confidence === 'medium' || confidence === 'low';
  return (
    <View style={styles.line}>
      <Ionicons name={icon} size={20} color={CRAYON.inkSub} />
      <Text style={styles.lineText}>{text}{unsure && <Text style={styles.unsure}> ?</Text>}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 28, color: CRAYON.ink },
  lines: { gap: 8 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  lineText: { flex: 1, fontSize: 16, lineHeight: 22, color: CRAYON.ink },
  unsure: { color: CRAYON.coral, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 44, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center' },
  chipText: { fontSize: 14, color: CRAYON.ink },
  links: { flexDirection: 'row', justifyContent: 'center', gap: 24 },
  link: { minHeight: 44, minWidth: 60, alignItems: 'center', justifyContent: 'center' },
  linkText: { fontSize: 15, color: CRAYON.inkSub },
});
