/**
 * 국가 설정 — 고른 나라의 공휴일이 캘린더에 보인다. 누르면 바로 저장하고, 고른 나라에 하트.
 */
import { useCallback, useState } from 'react';
import { ActivityIndicator, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { HeartMark } from '@/components/couple/CoupleArt';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonRow } from '@/components/couple/CrayonRow';
import { CrayonScreen } from '@/components/couple/CrayonScreen';
import { CRAYON, SETTINGS_CARD } from '@/constants/coupleTheme';
import { logError } from '@/lib/errorLogger';
import { SUPPORTED_COUNTRIES, type CountryCode } from '@/services/holidayService';
import { setUserCountry } from '@/services/userProfileService';
import { useAuthStore } from '@/stores/authStore';

export default function CountrySettingsScreen() {
  const { t } = useTranslation();
  const user = useAuthStore((s) => s.user);
  const setUser = useAuthStore((s) => s.setUser);
  const current = (user?.country_code ?? 'KR') as CountryCode;
  /** 저장 중인 나라(그 줄에 도는 표시) */
  const [saving, setSaving] = useState<CountryCode | null>(null);
  const [failed, setFailed] = useState(false);

  const pick = useCallback(async (code: CountryCode) => {
    if (code === current || !user) return;
    setSaving(code);
    setFailed(false);
    try {
      await setUserCountry(code);
      setUser({ ...user, country_code: code }); // 캘린더가 바로 새 공휴일을 쓰게
    } catch (error) {
      void logError({ context: 'settings.country', error });
      setFailed(true);
    } finally {
      setSaving(null);
    }
  }, [current, user, setUser]);

  return (
    <CrayonScreen title={t('couple.my_country')}>
      <Text style={styles.hint}>{t('settings.country_hint')}</Text>
      <CrayonBox seed={67} style={SETTINGS_CARD}>
        {SUPPORTED_COUNTRIES.map(({ code }, i) => (
          <CrayonRow
            key={code}
            label={t(`settings.country_${code}`)}
            selected={code === current}
            right={saving === code ? <ActivityIndicator size="small" color={CRAYON.coral} /> : code === current ? <HeartMark /> : null}
            onPress={() => { void pick(code); }}
            disabled={saving !== null}
            last={i === SUPPORTED_COUNTRIES.length - 1}
            testID={`settings-country-row-${code}`}
          />
        ))}
      </CrayonBox>
      {failed && <Text style={styles.error}>{t('couple.err_unknown')}</Text>}
    </CrayonScreen>
  );
}

const styles = StyleSheet.create({
  hint: { fontSize: 13, color: CRAYON.inkSub, textAlign: 'center' },
  error: { fontSize: 13, color: CRAYON.danger, textAlign: 'center' },
});
