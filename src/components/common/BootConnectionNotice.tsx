/**
 * BootConnectionNotice — 부팅 로딩 화면(AppSplash)의 편지 그림 아래 «서버 연결 안내». (2026-11-27)
 *
 * 언제 보이나: RootLayout 이 useBootConnectionNotice 로 판정한다.
 *   - 부팅(인증 초기화 + 프로필 조회)이 10초를 넘기거나
 *   - 프로필 조회가 «서버에 닿지 않음»(연결 실패·시간 초과·5xx)으로 끝났을 때
 * 부팅이 끝나면 로딩 화면과 함께 사라진다.
 *
 * LEAD 결정(11-27 문답): «안내 + 다시 시도» — 게스트로 떨어뜨리지 않고 다시 시도 버튼을 준다.
 *
 * @param onRetry - [다시 시도] 를 눌렀을 때 부른다(RootLayout 은 앱 전체 리로드를 넘긴다)
 *
 * ⚠️ 이 카드는 그림만 그린다 — 네트워크·스토어를 직접 읽지 않는다(판정은 훅, 동작은 서비스).
 */

import { View, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CRAYON } from '@/constants/coupleTheme';

export function BootConnectionNotice({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation();

  return (
    // 화면 읽기 프로그램이 로딩 화면 대신 이 안내를 바로 읽게 한다
    <View style={styles.wrap} accessibilityRole="alert" accessibilityLiveRegion="polite">
      <Text style={styles.title}>{t('offline.serverTitle')}</Text>
      <CrayonButton label={t('offline.serverRetry')} onPress={onRetry} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%', maxWidth: 320, gap: 16 },
  title: { fontSize: 16, lineHeight: 22, color: CRAYON.ink, textAlign: 'center' },
});
