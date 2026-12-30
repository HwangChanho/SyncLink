/**
 * WaitOverlay — 서버를 기다리는 동안 화면을 덮는 «잠시만요»(waitStore.withWait 가 켠다).
 *   - 0.3초 안에 끝나면 보이지 않는다(번쩍이지 않게)
 *   - 덮는 동안 누름을 막아 두 번 저장되지 않게 한다
 *   - 15초가 지나면 스스로 걷힌다 — 연결이 끊겨도 화면에 갇히지 않게
 */
import { Fragment, useEffect, useState } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CRAYON } from '@/constants/coupleTheme';
import { useWaitStore } from '@/stores/waitStore';

const SHOW_AFTER_MS = 300;
const GIVE_UP_MS = 15_000;
/** iOS 는 아래에서 올라온 화면(일정 등) 위에도 덮이게 따로 띄운다 */
const Layer = Platform.OS === 'ios' ? FullWindowOverlay : Fragment;

export function WaitOverlay() {
  const { t } = useTranslation();
  const waiting = useWaitStore((s) => s.count > 0);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    if (!waiting) return undefined;
    const show = setTimeout(() => setShown(true), SHOW_AFTER_MS);
    const giveUp = setTimeout(() => setShown(false), GIVE_UP_MS);
    return () => { clearTimeout(show); clearTimeout(giveUp); setShown(false); };
  }, [waiting]);

  if (!shown) return null;
  return (
    <Layer>
      <View style={styles.cover} accessibilityViewIsModal testID="wait-overlay">
        <CrayonBox seed={41} style={styles.card}>
          <ActivityIndicator color={CRAYON.coral} size="large" />
          <Text style={styles.text} accessibilityLiveRegion="polite">{t('common.wait')}</Text>
        </CrayonBox>
      </View>
    </Layer>
  );
}

const styles = StyleSheet.create({
  cover: {
    ...StyleSheet.absoluteFillObject, zIndex: 9000, alignItems: 'center', justifyContent: 'center',
    backgroundColor: 'rgba(30,26,23,0.25)',
  },
  card: { alignItems: 'center', gap: 12, paddingHorizontal: 32, paddingVertical: 24 },
  text: { fontSize: 16, color: CRAYON.ink },
});
