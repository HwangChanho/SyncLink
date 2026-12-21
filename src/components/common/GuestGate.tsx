/**
 * GuestGate — 로그인해야 쓰는 탭을 둘러보는 중에 열었을 때의 안내: 그림 · 한 줄 · 로그인 버튼.
 * 마이 탭과 (단계 I 에서 없앨) 스페이스 탭이 쓴다.
 */
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { LoveLetter } from '@/components/couple/CoupleArt';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CRAYON } from '@/constants/coupleTheme';

export interface GuestGateProps {
  /** 한 줄 안내, 예: t('auth.guest.gate_my') */
  description: string;
  testID?: string;
}

export function GuestGate({ description, testID }: GuestGateProps) {
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <SafeAreaView style={styles.fill} testID={testID}>
      <LoveLetter width={112} />
      <Text style={styles.text}>{description}</Text>
      <View style={styles.button}>
        <CrayonButton label={t('auth.guest.gate_cta')} onPress={() => router.push('/auth/login')} testID="guest-gate-login" />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 20, paddingHorizontal: 32, backgroundColor: CRAYON.paper },
  text: { fontSize: 16, color: CRAYON.ink, textAlign: 'center' },
  button: { width: '100%', maxWidth: 280 },
});
