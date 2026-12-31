/**
 * ChangeSheet — 일정 바꾸기 요청 하나를 누르면 여는 시트(111).
 * 답하기·거두기·확인은 AnswerSheet 가 맡고, 여기서는 «지금 → 바꿀 것»을 칸마다 한 줄로 보인다.
 */
import { StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CRAYON } from '@/constants/coupleTheme';
import { changeLines, type EventChange } from '@/lib/eventChange';
import { answerEventChange, cancelEventChange, clearEventChange } from '@/services/eventChangeService';
import { AnswerSheet } from './AnswerSheet';

export interface ChangeSheetProps {
  /** 누른 요청 — 부르는 쪽이 열 때만 그린다 */
  change: EventChange;
  partnerName: string;
  onClose: () => void;
  /** 서버에서 바뀌었다 — yes 면 일정도 바뀌었다 */
  onChanged: (yes: boolean) => void;
}

export function ChangeSheet({ change, partnerName, onClose, onChanged }: ChangeSheetProps) {
  const { t, i18n } = useTranslation();
  const lines = changeLines(change, t, i18n.language);
  const series = (change.now?.repeat_type ?? 'none') !== 'none';
  return (
    <AnswerSheet
      ask={change}
      fromLine={t(change.kind === 'delete' ? 'couple.change_del_from' : 'couple.change_from', { name: partnerName })}
      noLine={t('couple.change_no_from', { name: partnerName })}
      partnerName={partnerName}
      goneText={t('couple.change_gone')}
      testID="couple-change"
      onAnswer={(ok, reason) => answerEventChange(change.id, ok, reason)}
      onCancel={() => cancelEventChange(change.id)}
      onClear={() => clearEventChange(change.id)}
      onClose={onClose}
      onChanged={onChanged}
    >
      {lines.map((l) => (
        <View key={l.key} style={styles.line} testID={`couple-change-${l.key}`}>
          <Text style={styles.from} numberOfLines={3}>{l.from}</Text>
          <Text style={styles.to} numberOfLines={6}>{`→ ${l.to}`}</Text>
        </View>
      ))}
      {series && <Text style={styles.small}>{t(change.kind === 'delete' ? 'event.delete_all' : 'event.repeat_all')}</Text>}
    </AnswerSheet>
  );
}

const styles = StyleSheet.create({
  line: { alignItems: 'center', gap: 2, paddingTop: 6, maxWidth: '100%' },
  from: { fontSize: 14, color: CRAYON.inkSub, textAlign: 'center' },
  to: { fontSize: 16, fontWeight: '700', color: CRAYON.ink, textAlign: 'center' },
  small: { fontSize: 13, color: CRAYON.inkSub, textAlign: 'center', paddingTop: 6 },
});
