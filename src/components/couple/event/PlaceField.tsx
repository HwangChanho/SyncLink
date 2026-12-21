/**
 * PlaceField — 일정의 «장소» 한 줄. 적는 대로 저장되고, 앱에서는 아래에 장소 후보가 뜬다(누르면 채워진다).
 *   - 후보는 0.3초 멈췄을 때만 찾는다(구글 장소 검색은 부를 때마다 돈이 든다)
 *   - 웹은 구글 장소 검색이 브라우저에서 막혀(CORS) 후보 없이 글만 받는다
 */
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { NO_WEB_OUTLINE, Text, TextInput } from '@/components/common/AppText';
import { DashedLine } from '@/components/couple/DashedLine';
import { CRAYON } from '@/constants/coupleTheme';
import { searchPlaces, type PlaceSuggestion } from '@/services/placesService';

const DEBOUNCE_MS = 300;
const MAX_SUGGESTIONS = 4;

/** 앱 언어 → 구글 장소 검색 언어 */
function placeLanguage(locale: string): string {
  const code = locale.slice(0, 2).toLowerCase();
  if (code === 'ko' || code === 'ja') return code;
  return code === 'zh' ? 'zh-CN' : 'en';
}

/** 구글 요금 묶음 번호(한 번 고를 때까지의 검색이 한 건) */
function newSessionToken(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    return (c === 'x' ? r : (r % 4) + 8).toString(16);
  });
}

export interface PlaceFieldProps {
  value: string;
  onChange: (value: string) => void;
}

export function PlaceField({ value, onChange }: PlaceFieldProps) {
  const { t, i18n } = useTranslation();
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  /** 이미 정해진 값(불러온 값·고른 값) — 이것과 같으면 다시 찾지 않는다 */
  const settled = useRef(value);
  const session = useRef(newSessionToken());

  useEffect(() => {
    const query = value.trim();
    if (Platform.OS === 'web' || query.length < 2 || value === settled.current) {
      setSuggestions([]);
      return;
    }
    let stale = false;
    const timer = setTimeout(() => {
      searchPlaces(query, session.current, placeLanguage(i18n.language))
        .then((list) => { if (!stale) setSuggestions(list.slice(0, MAX_SUGGESTIONS)); })
        .catch(() => { if (!stale) setSuggestions([]); });   // 못 찾아도 적은 글은 그대로 저장된다
    }, DEBOUNCE_MS);
    return () => { stale = true; clearTimeout(timer); };
  }, [value, i18n.language]);

  const pick = (s: PlaceSuggestion) => {
    settled.current = s.description;
    session.current = newSessionToken();
    onChange(s.description);
  };

  return (
    <View style={styles.wrap}>
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={t('event.form.location')}
        placeholderTextColor={CRAYON.inkSub}
        accessibilityLabel={t('event.form.location')}
        style={[styles.input, NO_WEB_OUTLINE]}
        returnKeyType="done"
        maxLength={200}
        testID="event-location"
      />
      {suggestions.map((s) => (
        <Pressable key={s.placeId} onPress={() => pick(s)} style={styles.item} accessibilityRole="button">
          <DashedLine edge="top" />
          <Text style={styles.main} numberOfLines={1}>{s.mainText}</Text>
          {!!s.secondaryText && <Text style={styles.sub} numberOfLines={1}>{s.secondaryText}</Text>}
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1 },
  input: { minHeight: 44, fontSize: 16, color: CRAYON.ink, padding: 0 },
  item: { minHeight: 44, justifyContent: 'center' },
  main: { fontSize: 15, color: CRAYON.ink },
  sub: { fontSize: 12, color: CRAYON.inkSub },
});
