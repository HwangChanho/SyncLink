/**
 * OfflineBanner — a tiny strip shown at the top of the screen when the
 * device is offline. Driven by `useNetworkStatus` and rendered at the root
 * layout so it overlays every tab consistently.
 *
 * Design notes:
 *   - Hidden by default on initial render (`online === null`) so users
 *     don't see a flash of "You are offline" during the very first probe.
 *   - Positioned with `zIndex` above the navigation stack but below the
 *     lock overlay, which already claims z=9999.
 *
 * Sprint 15 TASK-1520.
 */

import { useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import { create } from 'zustand';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { useNetworkStatus } from '@/hooks/useNetworkStatus';
import { Text } from '@/components/common/AppText';
import { CRAYON } from '@/constants/coupleTheme';

/** 띠가 떠 있나 — 떠 있으면 띠가 상태 막대 자리를 이미 차지하므로, 여백을 직접 넣는 화면은 위쪽을 0 으로 한다 */
export const useOfflineBannerShown = create<{ shown: boolean }>(() => ({ shown: false }));

export function OfflineBanner() {
  const { t } = useTranslation();
  const { online } = useNetworkStatus();
  useEffect(() => { useOfflineBannerShown.setState({ shown: online === false }); }, [online]);

  // Only render when we have a definitive "offline" reading.
  if (online !== false) return null;

  return (
    // SafeAreaView with `edges=['top']` ensures the banner sits below the
    // status bar on iOS. We avoid `absoluteFillObject` because the banner
    // should reserve layout space (pushing navigation content down).
    <SafeAreaView edges={['top']} style={styles.safeArea}>
      <View
        style={styles.container}
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
      >
        <Ionicons name="cloud-offline-outline" size={16} color={CRAYON.ink} />
        <Text style={styles.text}>{t('offline.banner')}</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  // Sit above the Stack navigator but below the lock overlay (9999).
  safeArea: { backgroundColor: CRAYON.butter, zIndex: 100 },
  container: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    gap: 8, paddingVertical: 8, paddingHorizontal: 12,
  },
  text: { fontSize: 14, color: CRAYON.ink },
});
