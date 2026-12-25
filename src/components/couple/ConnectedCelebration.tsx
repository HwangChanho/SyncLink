/**
 * ConnectedCelebration — 연결되는 순간 홈 위에 2초 겹쳐 뜨는 축하 장면(2.0, LEAD 12-20 «2화면 + 홈 위 축하»).
 *
 * 따로 화면을 만들지 않는다 — 누를 것 없이 떴다가 사라진다(화면을 탭하면 바로 닫힌다).
 * 커플마다 한 번만: 본 적 있는 커플 공간 id 를 기기에 기록한다(두 사람 각자 자기 폰에서 한 번씩).
 * 초대한 쪽은 앱을 다시 열거나 앞으로 가져올 때(useCoupleGate 의 다시 읽기) 상대가 들어온 걸 보고 뜬다.
 * 연결된 지 7일이 지난 사이는 띄우지 않는다 — 새 휴대폰·다시 설치면 기록이 없어 오래된 사이에도 «연결!»이 떴다.
 * 햅틱: 연결 축하는 햅틱을 쓰는 세 순간 중 하나(계획서 «모션·햅틱»).
 */
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, FadeOut, ZoomIn } from 'react-native-reanimated';
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { trackFunnel } from '@/services/funnelService';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';
import { HeartMark, SeatPair } from './CoupleArt';

/** 본 축하를 기록하는 키 앞부분(+ 커플 공간 id) */
const SEEN_PREFIX = '@uriharu/celebrated/';
/** 이만큼 지난 연결은 축하하지 않는다 */
const FRESH_MS = 7 * 86_400_000;
/** 떠 있는 시간 */
const SHOW_MS = 2000;

/** 흩뿌린 낙서(위치는 화면 비율) — 시안 mock-simple ③ 과 같은 배치 */
const DOODLES = [
  { left: '8%', top: '16%', size: 34, color: CRAYON.coral, rotate: '-12deg' },
  { left: '78%', top: '14%', size: 28, color: CRAYON.butter, rotate: '10deg' },
  { left: '12%', top: '66%', size: 26, color: CRAYON.sky, rotate: '0deg' },
  { left: '76%', top: '62%', size: 30, color: CRAYON.sky, rotate: '14deg' },
  { left: '44%', top: '9%', size: 24, color: CRAYON.coral, rotate: '0deg' },
  { left: '84%', top: '80%', size: 28, color: CRAYON.butter, rotate: '-8deg' },
] as const;

export function ConnectedCelebration() {
  const { t } = useTranslation();
  const couple = useCoupleStore((s) => s.couple);
  const myNickname = useAuthStore((s) => s.user?.nickname ?? '');
  const [visible, setVisible] = useState(false);

  const spaceId = couple?.spaceId ?? null;
  const hasPartner = !!couple?.partner;
  const linkedAt = couple?.linkedAt;

  // 상대가 들어온 커플인데 아직 축하를 안 봤으면 띄운다
  useEffect(() => {
    if (!spaceId || !hasPartner) return undefined;
    if (linkedAt && Date.now() - Date.parse(linkedAt) > FRESH_MS) return undefined;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    void (async () => {
      const key = SEEN_PREFIX + spaceId;
      if (await AsyncStorage.getItem(key)) return;
      if (cancelled) return;
      await AsyncStorage.setItem(key, '1');
      void trackFunnel('couple_connected', { always: true });
      setVisible(true);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
      timer = setTimeout(() => setVisible(false), SHOW_MS);
    })();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      setVisible(false); // 떠 있는 사이 상대가 바뀌면 시계가 멈춰 안 닫힌다
    };
  }, [spaceId, hasPartner, linkedAt]);

  if (!visible || !couple?.partner) return null;

  return (
    <Animated.View entering={FadeIn.duration(220)} exiting={FadeOut.duration(320)} style={styles.overlay} testID="couple-connected-celebration">
      <Pressable style={StyleSheet.absoluteFill} onPress={() => setVisible(false)} accessibilityRole="button" accessibilityLabel={t('couple.close')}>
        {DOODLES.map((d, i) => (
          <View key={i} style={[styles.doodle, { left: d.left, top: d.top, transform: [{ rotate: d.rotate }] }]}>
            <HeartMark size={d.size} color={d.color} />
          </View>
        ))}
        <View style={styles.center}>
          <Animated.View entering={ZoomIn.springify().duration(420).dampingRatio(0.6)}>
            <SeatPair
              size={104}
              left={{ label: myNickname || t('couple.me'), color: CRAYON.butter }}
              right={{ label: couple.partner.nickname, color: CRAYON.sky }}
            />
          </Animated.View>
          <Text style={styles.title} accessibilityRole="header">{t('couple.connected')}</Text>
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(251,244,232,0.94)', zIndex: 50 },
  doodle: { position: 'absolute' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16 },
  title: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 40, color: CRAYON.ink },
});
