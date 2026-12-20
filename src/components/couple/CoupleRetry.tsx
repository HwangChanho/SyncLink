/**
 * CoupleRetry — 로그인했지만 내 커플을 못 읽었을 때(오프라인·서버 오류) 홈·질문·사진 탭이 보이는 한 장(2.0).
 *
 * 이동 규칙(useCoupleGate)은 읽기 실패 때 막지 않고 탭을 보여 준다 → 커플 화면은 그릴 공간이 없으므로
 * 봉투 그림 + 한 줄 + «다시 시도»(커플 다시 읽기)만. 앱이 다시 앞으로 오면 이동 규칙도 다시 읽는다.
 */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { Envelope } from '@/components/couple/CoupleArt';
import { CRAYON } from '@/constants/coupleTheme';
import { useCoupleStore } from '@/stores/coupleStore';

export function CoupleRetry() {
  const { t } = useTranslation();
  const refresh = useCoupleStore((s) => s.refresh);
  const [busy, setBusy] = useState(false);

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <View style={styles.center} testID="couple-retry">
        <Envelope width={96} />
        <Text style={styles.text}>{t('couple.err_unknown')}</Text>
        <View style={styles.button}>
          <CrayonButton
            label={t('common.retry')}
            variant="secondary"
            loading={busy}
            onPress={() => {
              setBusy(true);
              void refresh().finally(() => setBusy(false));
            }}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CRAYON.paper },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, paddingHorizontal: 20 },
  text: { fontSize: 15, color: CRAYON.inkSub, textAlign: 'center' },
  button: { width: 200 },
});
