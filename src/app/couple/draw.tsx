/**
 * 손글씨 그리기(2.0 단계 D-2 · 시안 docs/design/couple-2.0/mock-draw.png ①).
 *
 * 한 화면 = 제목 → 정사각형 종이 → 색 5개·지우개 → 굵기 3개 → «보내기».
 *   - 종이의 점선 띠 = 상대 잠금 화면 위젯에 보이는 자리(잠금 화면 위젯은 가로로 길다)
 *   - 보내면 상대에게 알림이 바로 가고, 상대 위젯에 뜬다
 *   - 그리다 나가면 한 번 묻는다(그림은 어디에도 저장되지 않는다)
 * 여는 곳: 홈의 연필 · 사진 탭 «그림» · 그림 위젯 · 받은 그림의 «답장».
 */
import { useCallback, useEffect, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { GoHome } from '@/components/common/GoHome';
import { Text } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { DrawCanvas } from '@/components/couple/draw/DrawCanvas';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { DRAW_COLORS, DRAW_WIDTHS, LOCK_BAND, isOverLimit, type Stroke } from '@/lib/drawing';
import { logError } from '@/lib/errorLogger';
import { showAlert } from '@/lib/webAlert';
import { sendDrawing } from '@/services/coupleDrawingService';
import { useLiveDrawing } from '@/hooks/useLiveDrawing';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';

/** 굵기 단추에 보이는 점 크기(px) */
const DOT_SIZES = [8, 14, 22] as const;

/** 닫기 — 위젯에서 바로 열었으면 돌아갈 화면이 없다 */
function close(): void {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)');
}

export default function CoupleDrawScreen() {
  const couple = useCoupleStore((s) => s.couple);
  const state = useCoupleStore((s) => s.state);
  const refresh = useCoupleStore((s) => s.refresh);
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const authLoading = useAuthStore((s) => s.isLoading);
  // 위젯으로 바로 열면(앱이 꺼져 있었음) 탭을 거치지 않아 커플을 읽어 줄 곳이 없다 — 여기서 읽는다
  useEffect(() => {
    if (isAuthenticated && state === 'idle') void refresh();
  }, [isAuthenticated, state, refresh]);

  // 다 읽기 전에는 «상대 없음»으로 단정하지 않는다
  if (authLoading || (isAuthenticated && !couple && (state === 'idle' || state === 'loading'))) {
    return <View style={styles.screen} />;
  }
  if (!couple?.partner) return <GoHome />;
  return <DrawView key={couple.spaceId} spaceId={couple.spaceId} partnerName={couple.partner.nickname} />;
}

function DrawView({ spaceId, partnerName }: { spaceId: string; partnerName: string }) {
  const { t } = useTranslation();
  const [strokes, setStrokes] = useState<Stroke[]>([]);
  /** 되돌리기 — 바꾸기 전 획들 */
  const [history, setHistory] = useState<Stroke[][]>([]);
  /** 색 번호. null = 지우개 */
  const [color, setColor] = useState<number | null>(0);
  const [width, setWidth] = useState(1);
  const [size, setSize] = useState(0);
  const [sending, setSending] = useState(false);
  /** 아래 한 줄 알림 — 보내기 실패 · 종이가 가득 참 */
  const [notice, setNotice] = useState<string | null>(null);

  const { live, finish } = useLiveDrawing(spaceId, strokes);

  const handleStroke = useCallback((stroke: Stroke) => {
    const next = [...strokes, stroke];
    if (isOverLimit(next)) {
      setNotice(t('couple.d_full'));
      return;
    }
    setHistory((h) => [...h, strokes]);
    setStrokes(next);
  }, [strokes, t]);

  const handleErase = useCallback((left: Stroke[], first: boolean) => {
    if (first) setHistory((h) => [...h, strokes]);
    setStrokes(left);
    setNotice(null);
  }, [strokes]);

  const undo = useCallback(() => {
    const before = history[history.length - 1];
    if (!before) return;
    setStrokes(before);
    setHistory(history.slice(0, -1));
    setNotice(null);
  }, [history]);

  const send = useCallback(async () => {
    setSending(true);
    setNotice(null);
    try {
      await sendDrawing(spaceId, strokes);
      finish();
      // 보낸 그림이 놓이는 곳(낙서장)으로 — 갔다는 것을 눈으로 본다
      router.dismissTo('/(tabs)/photos?tab=drawings');
    } catch (error) {
      logError({ context: 'couple.draw.send', error });
      setNotice(t('couple.err_unknown'));
      setSending(false);
    }
  }, [spaceId, strokes, finish, t]);

  const leave = useCallback(() => {
    if (strokes.length === 0) {
      close();
      return;
    }
    showAlert(t('couple.d_leave'), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('couple.d_leave_ok'), style: 'destructive', onPress: close },
    ]);
  }, [strokes.length, t]);

  // Android 의 뒤로 키·가장자리 밀기도 ✕ 와 같게 묻는다(iOS 의 밀어서 뒤로는 app/_layout 에서 껐다)
  useFocusEffect(useCallback(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { leave(); return true; });
    return () => sub.remove();
  }, [leave]));

  return (
    <SafeAreaView style={styles.screen} testID="couple-draw">
      <View style={styles.column}>
        <View style={styles.top}>
          <Pressable onPress={leave} style={styles.icon} accessibilityRole="button" accessibilityLabel={t('couple.close')} testID="couple-draw-close">
            <Ionicons name="close" size={26} color={CRAYON.ink} />
          </Pressable>
          <Text style={styles.title} numberOfLines={1} adjustsFontSizeToFit accessibilityRole="header">
            {t('couple.d_title', { name: partnerName || t('couple.q_partner_default') })}
          </Text>
          <Pressable
            onPress={undo}
            disabled={history.length === 0}
            style={[styles.icon, history.length === 0 && styles.dim]}
            accessibilityRole="button"
            accessibilityLabel={t('couple.d_undo')}
            testID="couple-draw-undo"
          >
            <Ionicons name="arrow-undo-outline" size={24} color={CRAYON.ink} />
          </Pressable>
        </View>

        {/* 상대 iPhone 에 실시간으로 보이는 중(받을 수 있을 때만). 자리를 늘 비워 둬 종이가 들썩이지 않는다 */}
        <View style={styles.liveRow}>
          {live && (
            <View style={styles.live} testID="couple-draw-live">
              <View style={styles.liveDot} />
              <Text style={styles.liveText} numberOfLines={1}>{t('couple.d_live')}</Text>
            </View>
          )}
        </View>

        {/* 종이 — 남는 자리에 들어가는 가장 큰 정사각형 */}
        <View
          style={styles.area}
          onLayout={(e) => setSize(Math.floor(Math.min(e.nativeEvent.layout.width, e.nativeEvent.layout.height)))}
        >
          {size > 0 && (
            <CrayonBox seed={91} style={{ width: size, height: size }}>
              <View
                pointerEvents="none"
                style={[styles.band, { top: (size * LOCK_BAND.y) / 1000, height: (size * LOCK_BAND.h) / 1000 }]}
              >
                <Ionicons name="lock-closed-outline" size={13} color={CRAYON.inkSub} accessibilityLabel={t('couple.d_lock')} />
              </View>
              <DrawCanvas size={size} strokes={strokes} color={color} width={width} onStroke={handleStroke} onErase={handleErase} />
            </CrayonBox>
          )}
        </View>

        <View style={styles.tools}>
          {DRAW_COLORS.map((c, i) => (
            <Pressable
              key={c}
              onPress={() => setColor(i)}
              style={[styles.ring, color === i && styles.ringOn]}
              accessibilityRole="radio"
              accessibilityState={{ selected: color === i }}
              accessibilityLabel={t(`couple.d_color_${i as 0 | 1 | 2 | 3 | 4}`)}
              testID={`couple-draw-color-${i}`}
            >
              <View style={[styles.swatch, { backgroundColor: c }]} />
            </Pressable>
          ))}
          <Pressable
            onPress={() => setColor(null)}
            style={[styles.ring, color === null && styles.ringOn]}
            accessibilityRole="radio"
            accessibilityState={{ selected: color === null }}
            accessibilityLabel={t('couple.d_eraser')}
            testID="couple-draw-eraser"
          >
            <Eraser />
          </Pressable>
        </View>
        <View style={styles.tools}>
          {DRAW_WIDTHS.map((w, i) => (
            <Pressable
              key={w}
              onPress={() => setWidth(i)}
              disabled={color === null}
              style={[styles.dotArea, color === null && styles.dim]}
              accessibilityRole="radio"
              accessibilityState={{ selected: width === i }}
              accessibilityLabel={t(`couple.d_width_${i as 0 | 1 | 2}`)}
              testID={`couple-draw-width-${i}`}
            >
              <View style={{ width: DOT_SIZES[i], height: DOT_SIZES[i], borderRadius: 11, backgroundColor: width === i ? CRAYON.ink : CRAYON.divider }} />
            </Pressable>
          ))}
        </View>

        {notice && <Text style={styles.notice}>{notice}</Text>}
        <CrayonButton
          label={t('couple.d_send')}
          onPress={() => { void send(); }}
          loading={sending}
          disabled={strokes.length === 0}
          testID="couple-draw-send"
        />
      </View>
    </SafeAreaView>
  );
}

/** 지우개 그림 — 비스듬한 두 색 토막 */
function Eraser() {
  return (
    <View style={styles.eraser}>
      <View style={styles.eraserTip} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CRAYON.paper },
  column: { flex: 1, width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 20, paddingBottom: 16, gap: 10 },
  top: { flexDirection: 'row', alignItems: 'center', marginHorizontal: -12 },
  icon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontFamily: CRAYON_DISPLAY_FONT, fontSize: 26, color: CRAYON.ink },
  liveRow: { height: 30, alignItems: 'center' },
  live: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 30, paddingHorizontal: 14, borderRadius: 15, backgroundColor: CRAYON.ink },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: CRAYON.coral },
  liveText: { fontSize: 13, color: CRAYON.card },
  area: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  band: {
    position: 'absolute', left: 8, right: 8, borderWidth: 1.5, borderStyle: 'dashed', borderColor: CRAYON.divider, borderRadius: 14,
    paddingHorizontal: 8, paddingTop: 6,
  },
  tools: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  ring: { width: 46, height: 46, borderRadius: 23, borderWidth: 3, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  ringOn: { borderColor: CRAYON.ink },
  swatch: { width: 34, height: 34, borderRadius: 17 },
  dotArea: { flex: 1, height: 44, alignItems: 'center', justifyContent: 'center' },
  eraser: { width: 32, height: 20, borderRadius: 5, backgroundColor: CRAYON.card, borderWidth: 2, borderColor: CRAYON.ink, overflow: 'hidden', transform: [{ rotate: '-30deg' }] },
  eraserTip: { width: 12, height: '100%', backgroundColor: '#FBE3DE', borderRightWidth: 2, borderColor: CRAYON.ink },
  dim: { opacity: 0.35 },
  notice: { fontSize: 13, color: CRAYON.danger, textAlign: 'center' },
});
