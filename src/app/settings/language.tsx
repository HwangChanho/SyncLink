/**
 * 언어 설정 — 누르면 바로 바뀐다. 고른 언어에 하트.
 * 이름은 그 언어 글자로만 적는다(어떤 언어로 켜져 있어도 자기 언어를 찾을 수 있게).
 */
import { useTranslation } from 'react-i18next';
import { HeartMark } from '@/components/couple/CoupleArt';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonRow } from '@/components/couple/CrayonRow';
import { CrayonScreen } from '@/components/couple/CrayonScreen';
import { SETTINGS_CARD } from '@/constants/coupleTheme';
import { useLanguage } from '@/hooks/useLanguage';
import type { SupportedLocale } from '@/lib/i18n';

const LANGUAGES: { locale: SupportedLocale; name: string }[] = [
  { locale: 'ko', name: '한국어' },
  { locale: 'en', name: 'English' },
  { locale: 'zh', name: '中文' },
  { locale: 'ja', name: '日本語' },
];

export default function LanguageSettingsScreen() {
  const { t } = useTranslation();
  const { currentLanguage, changeLanguage } = useLanguage();

  return (
    <CrayonScreen title={t('couple.my_language')}>
      <CrayonBox seed={61} style={SETTINGS_CARD}>
        {LANGUAGES.map(({ locale, name }, i) => (
          <CrayonRow
            key={locale}
            label={name}
            selected={locale === currentLanguage}
            right={locale === currentLanguage ? <HeartMark /> : null}
            onPress={() => { void changeLanguage(locale); }}
            last={i === LANGUAGES.length - 1}
            testID={`settings-language-row-${locale}`}
          />
        ))}
      </CrayonBox>
    </CrayonScreen>
  );
}
