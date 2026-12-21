/**
 * PauseSheet — «잠시 멈추기»(시안 mock-loc ④). 고르면 바로 멈춘다(확인 단추 없음 — 다시 켜기가 한 번 누름이라 되돌리기 쉽다).
 * 맨 아래 «끄기»는 위치와 내역이 지워지므로 한 번 더 묻는다.
 */
import { StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonRow } from '@/components/couple/CrayonRow';
import { CrayonSheet } from '@/components/couple/CrayonSheet';
import { CRAYON, CRAYON_DISPLAY_FONT, SETTINGS_CARD } from '@/constants/coupleTheme';
import { PAUSED_BY_HAND, pauseUntil } from '@/lib/coupleLocation';
import { showAlert } from '@/lib/webAlert';

export interface PauseSheetProps {
  visible: boolean;
  partnerName: string;
  /** 이 휴대폰에서 보내고 있나 — 아니면(다른 기기에서 켬) 끄기만 보인다 */
  canPause: boolean;
  onClose: () => void;
  /** @param until - 끝나는 때(ms) 또는 PAUSED_BY_HAND */
  onPause: (until: number) => void;
  onTurnOff: () => void;
}

export function PauseSheet({ visible, partnerName, canPause, onClose, onPause, onTurnOff }: PauseSheetProps) {
  const { t } = useTranslation();
  const confirmOff = () => showAlert(t('couple.loc_off'), t('couple.loc_off_sub'), [
    { text: t('common.cancel'), style: 'cancel' },
    { text: t('couple.loc_off'), style: 'destructive', onPress: onTurnOff },
  ]);
  return (
    <CrayonSheet visible={visible} onClose={onClose} testID="couple-location-pause">
      <Text style={styles.title}>{canPause ? t('couple.loc_pause') : t('couple.loc_title')}</Text>
      {canPause && (
        <>
          <Text style={styles.note}>{t('couple.loc_pause_note', { name: partnerName })}</Text>
          <CrayonBox seed={86} style={SETTINGS_CARD}>
            <CrayonRow label={t('couple.loc_pause_hour')} right={null} onPress={() => onPause(pauseUntil('hour', new Date()))} testID="couple-location-pause-hour" />
            <CrayonRow label={t('couple.loc_pause_today')} sub={t('couple.loc_pause_today_sub')} right={null} onPress={() => onPause(pauseUntil('today', new Date()))} testID="couple-location-pause-today" />
            <CrayonRow label={t('couple.loc_pause_hand')} right={null} onPress={() => onPause(PAUSED_BY_HAND)} testID="couple-location-pause-hand" last />
          </CrayonBox>
        </>
      )}
      <CrayonBox seed={87} style={SETTINGS_CARD}>
        <CrayonRow label={t('couple.loc_off')} danger right={null} onPress={confirmOff} testID="couple-location-off" last />
      </CrayonBox>
    </CrayonSheet>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 24, color: CRAYON.ink },
  note: { fontSize: 14, color: CRAYON.inkSub },
});
