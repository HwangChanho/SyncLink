/**
 * 위치를 보낸 내역(2.0 단계 L) — 누구에게, 언제부터 언제까지, 몇 번. 위치 자체는 남기지 않는다.
 * 위치정보법 제24조 ③(내역 열람)과 제19조 ④(즉시 통보로 바꾸기)를 이 화면이 맡는다.
 */
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonRow } from '@/components/couple/CrayonRow';
import { CrayonScreen } from '@/components/couple/CrayonScreen';
import { CrayonSwitch } from '@/components/couple/CrayonSwitch';
import { CRAYON, SETTINGS_CARD } from '@/constants/coupleTheme';
import { formatDay } from '@/lib/coupleDays';
import { changeDigest, readDeviceShares } from '@/lib/locationShare';
import { listHistory, type LocationHistoryDay } from '@/services/coupleLocationService';

export default function LocationHistoryScreen() {
  const { t, i18n } = useTranslation();
  const [days, setDays] = useState<LocationHistoryDay[] | null>(null);
  /** 보낼 때마다 알림 — 이 휴대폰에서 켰을 때만 고를 수 있다(null = 안 켬) */
  const [each, setEach] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);

  useFocusEffect(useCallback(() => {
    listHistory().then((list) => { setDays(list); setFailed(false); }).catch(() => { setDays([]); setFailed(true); });
    // 상대마다 켤 때 다르게 골랐을 수 있다 → 하나라도 «보낼 때마다»면 켜진 것으로 보인다. 바꾸면 모두 같아진다
    readDeviceShares().then((all) => {
      const shares = Object.values(all);
      setEach(shares.length > 0 ? shares.some((s) => !s.digest) : null);
    }).catch(() => undefined);
  }, []));

  const change = async (on: boolean) => {
    setEach(on);
    setFailed(false);
    try { await changeDigest(!on); } catch { setEach(!on); setFailed(true); }
  };

  const time = new Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit', hour12: false });
  const label = t('couple.loc_history_each');
  return (
    <CrayonScreen title={t('couple.loc_history')} testID="couple-location-history">
      {each !== null && (
        <CrayonBox seed={91} style={SETTINGS_CARD}>
          <CrayonRow
            label={label}
            sub={t('couple.loc_history_each_sub')}
            right={<CrayonSwitch value={each} onChange={(on) => { void change(on); }} label={label} testID="couple-location-each" />}
            last
          />
        </CrayonBox>
      )}
      {failed && <Text style={styles.notice}>{t('couple.err_unknown')}</Text>}
      {days === null && <ActivityIndicator color={CRAYON.coral} />}
      {days?.length === 0 && !failed && <Text style={styles.small}>{t('couple.loc_history_empty')}</Text>}
      {days !== null && days.length > 0 && (
        <CrayonBox seed={93} style={SETTINGS_CARD}>
          {days.map((d, i) => (
            <CrayonRow
              key={`${d.day}:${d.receiver ?? ''}`}
              label={formatDay(d.day, i18n.language)}
              sub={`${d.receiver ?? '—'} · ${time.format(new Date(d.firstAt))}–${time.format(new Date(d.lastAt))}`}
              value={t('couple.loc_history_times', { n: d.times })}
              right={null}
              last={i === days.length - 1}
            />
          ))}
        </CrayonBox>
      )}
      <Text style={styles.small}>{t('couple.loc_history_keep')}</Text>
    </CrayonScreen>
  );
}

const styles = StyleSheet.create({
  small: { fontSize: 13, color: CRAYON.inkSub, textAlign: 'center' },
  notice: { fontSize: 13, color: CRAYON.danger, textAlign: 'center' },
});
