/**
 * 손글씨 그리기(2.0 단계 D-2 · 시안 docs/design/couple-2.0/mock-draw.png ①).
 *
 * 한 화면 = 제목 → 정사각형 종이 → 색 5개·지우개 → 굵기 3개 → «보내기».
 *   - 종이의 점선 띠 = 상대 잠금 화면 위젯에 보이는 자리(잠금 화면 위젯은 가로로 길다)
 *   - 보내면 상대에게 알림이 바로 가고, 상대 위젯에 뜬다
 *   - 둘의 사진을 바탕으로 깔 수 있다. 상대도 이 화면에 있으면 서로의 획이 긋는 대로 보인다(103)
 *   - 그리다 나가면 한 번 묻는다(그림은 어디에도 저장되지 않는다)
 * 여는 곳: 홈의 연필 · 사진 탭 «그림» · 그림 위젯 · 받은 그림의 «답장».
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { GoHome } from '@/components/common/GoHome';
import { Text } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { DrawCanvas, LiveStroke } from '@/components/couple/draw/DrawCanvas';
import { DrawingPhoto, DrawingView } from '@/components/couple/draw/DrawingView';
import { DrawPhotoSheet } from '@/components/couple/draw/DrawPhotoSheet';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { DRAW_COLORS, DRAW_WIDTHS, LOCK_BAND, isOverLimit, type Stroke } from '@/lib/drawing';
import { logError } from '@/lib/errorLogger';
import { showAlert } from '@/lib/webAlert';
import { sendDrawing } from '@/services/coupleDrawingService';
import { callToDraw } from '@/services/coupleDrawRoomService';
import { getPhoto, type CouplePhoto } from '@/services/couplePhotoService';
import { useDrawTogether } from '@/hooks/useDrawTogether';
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
  const me = useAuthStore((s) => s.user?.id);
  const { photo } = useLocalSearchParams<{ photo?: string }>();
  const authLoading = useAuthStore((s) => s.isLoading);
  // 위젯으로 바로 열면(앱이 꺼져 있었음) 탭을 거치지 않아 커플을 읽어 줄 곳이 없다 — 여기서 읽는다
  useEffect(() => {
    if (isAuthenticated && state === 'idle') void refresh();
  }, [isAuthenticated, state, refresh]);

  // 다 읽기 전에는 «상대 없음»으로 단정하지 않는다
  if (authLoading || (isAuthenticated && !couple && (state === 'idle' || state === 'loading'))) {
    return <View style={styles.screen} />;
  }
  if (!couple?.partner || !me) return <GoHome />;
  return <DrawView key={couple.spaceId} spaceId={couple.spaceId} me={me} firstPhotoId={photo ?? null} partnerName={couple.partner.nickname} />;
}

/** 보낸 그림이 놓이는 곳(낙서장)으로 — 갔다는 것을 눈으로 본다 */
const goToDrawings = () => router.dismissTo('/(tabs)/photos?tab=drawings');

function DrawView({ spaceId, me, firstPhotoId, partnerName }: { spaceId: string; me: string; firstPhotoId: string | null; partnerName: string }) {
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

  const { together, theirs, photoId, setPhotoId, tellLive, tellSent, tellLeft } = useDrawTogether(spaceId, me, strokes, firstPhotoId, goToDrawings);
  /** 종이에 보이는 획 전부(보낼 것) — 상대 획 위에 내 획 */
  const all = useMemo(() => [...theirs.strokes, ...strokes], [theirs.strokes, strokes]);
  const { live, finish } = useLiveDrawing(spaceId, strokes, all, together);

  /** 바탕 사진 — 상대가 고른 것은 id 만 오므로 여기서 읽는다 */
  const [photo, setPhoto] = useState<CouplePhoto | null>(null);
  const [picking, setPicking] = useState(false);
  /** 사진을 못 읽어 다시 읽는 횟수 — 그냥 두면 두 폰의 바탕이 다른 채 남는다 */
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!photoId || photo?.id === photoId) return undefined;
    let gone = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    getPhoto(photoId).then((p) => { if (!gone) setPhoto(p); }).catch((error) => {
      if (gone) return;
      if (retry === 0) logError({ context: 'couple.draw.photo', error });
      timer = setTimeout(() => setRetry((n) => n + 1), 3000);
    });
    return () => { gone = true; clearTimeout(timer); };
  }, [photoId, photo?.id, retry]);
  /** 지금 깔린 사진 */
  const paper = photo && photo.id === photoId ? photo : null;

  const [called, setCalled] = useState(false);
  // 서버의 쿨타임(1분)이 지나면 다시 부를 수 있다
  useEffect(() => {
    if (!called) return undefined;
    const timer = setTimeout(() => setCalled(false), 60_000);
    return () => clearTimeout(timer);
  }, [called]);
  const call = useCallback(() => {
    setCalled(true);
    setNotice(null);
    callToDraw(spaceId).catch((error) => {
      logError({ context: 'couple.draw.call', error });
      setCalled(false);
      setNotice(t('couple.err_unknown'));
    });
  }, [spaceId, t]);

  const handleStroke = useCallback((stroke: Stroke) => {
    const next = [...strokes, stroke];
    if (isOverLimit([...theirs.strokes, ...next])) {
      tellLive(null);
      setNotice(t('couple.d_full'));
      return;
    }
    setHistory((h) => [...h, strokes]);
    setStrokes(next);
  }, [strokes, theirs.strokes, tellLive, t]);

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
      await sendDrawing(spaceId, all, photoId);
      finish();
      tellSent();
      goToDrawings();
    } catch (error) {
      logError({ context: 'couple.draw.send', error });
      setNotice(t('couple.err_unknown'));
      setSending(false);
    }
  }, [spaceId, all, photoId, finish, tellSent, t]);

  const leave = useCallback(() => {
    if (strokes.length === 0) {
      close();
      return;
    }
    showAlert(t('couple.d_leave'), undefined, [
      { text: t('common.cancel'), style: 'cancel' },
      { text: t('couple.d_leave_ok'), style: 'destructive', onPress: () => { tellLeft(); close(); } },
    ]);
  }, [strokes.length, tellLeft, t]);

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

        {/* 상대가 같은 종이에 있으면 «같이», 아니면 부르기. 상대 iPhone 잠금 화면에 보이는 중이면 그것도 알린다 */}
        <View style={styles.liveRow}>
          {(together || live) && (
            <View style={styles.live} testID={together ? 'couple-draw-together' : 'couple-draw-live'} accessibilityLiveRegion="polite">
              <View style={styles.liveDot} />
              <Text style={styles.liveText} numberOfLines={1}>{t(together ? 'couple.d_together' : 'couple.d_live')}</Text>
            </View>
          )}
          {!together && (
            <Pressable onPress={call} disabled={called} hitSlop={8} style={[styles.call, called && styles.dim]} accessibilityRole="button" testID="couple-draw-call">
              <Ionicons name={called ? 'checkmark' : 'notifications-outline'} size={15} color={CRAYON.ink} />
              <Text style={styles.callText} numberOfLines={1}>{t(called ? 'couple.d_called' : 'couple.d_call')}</Text>
            </Pressable>
          )}
        </View>

        {/* 종이 — 남는 자리에 들어가는 가장 큰 정사각형 */}
        <View
          style={styles.area}
          onLayout={(e) => setSize(Math.floor(Math.min(e.nativeEvent.layout.width, e.nativeEvent.layout.height)))}
        >
          {size > 0 && (
            <CrayonBox seed={91} stroke={paper ? null : CRAYON.ink} style={{ width: size, height: size }}>
              {paper ? (
                // key: 띠와 사진 틀이 네이티브 뷰 하나를 돌려쓰면 Android 에서 사진이 안 보인다(12-26 확인)
                <View key="photo" style={styles.photo}><DrawingPhoto photo={paper} size={size} /></View>
              ) : (
                <View
                  key="band"
                  pointerEvents="none"
                  style={[styles.band, { top: (size * LOCK_BAND.y) / 1000, height: (size * LOCK_BAND.h) / 1000 }]}
                >
                  <Ionicons name="lock-closed-outline" size={13} color={CRAYON.inkSub} accessibilityLabel={t('couple.d_lock')} />
                </View>
              )}
              {/* 상대가 그린 것 — 내 손은 위의 내 종이가 받는다 */}
              <View style={StyleSheet.absoluteFill} pointerEvents="none" testID="couple-draw-theirs">
                <DrawingView strokes={theirs.strokes} size={size} halo={paper != null} />
                {theirs.live && <LiveStroke stroke={theirs.live} size={size} halo={paper != null} />}
              </View>
              <DrawCanvas
                size={size} strokes={strokes} color={color} width={width} halo={paper != null}
                onLive={tellLive} onStroke={handleStroke} onErase={handleErase}
              />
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
          <Pressable onPress={() => setPicking(true)} style={styles.dotArea} accessibilityRole="button" accessibilityLabel={t('couple.d_photo')} testID="couple-draw-photo-open">
            <Ionicons name="image-outline" size={26} color={CRAYON.ink} />
          </Pressable>
        </View>

        {notice && <Text style={styles.notice}>{notice}</Text>}
        <CrayonButton
          label={t('couple.d_send')}
          onPress={() => { void send(); }}
          loading={sending}
          disabled={all.length === 0}
          testID="couple-draw-send"
        />
      </View>
      <DrawPhotoSheet
        visible={picking}
        spaceId={spaceId}
        hasPhoto={photoId != null}
        onPick={(p) => {
          if (p) setPhoto(p);
          setPhotoId(p?.id ?? null);
          setPicking(false);
        }}
        onFull={() => { setPicking(false); router.push('/subscription/paywall?from=photos'); }}
        onClose={() => setPicking(false)}
      />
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
  liveRow: { height: 30, flexDirection: 'row', justifyContent: 'center', gap: 8 },
  live: { flexDirection: 'row', alignItems: 'center', gap: 7, height: 30, paddingHorizontal: 14, borderRadius: 15, backgroundColor: CRAYON.ink },
  liveDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: CRAYON.coral },
  liveText: { fontSize: 13, color: CRAYON.card },
  call: { flexDirection: 'row', alignItems: 'center', gap: 5, height: 30, paddingHorizontal: 14, borderRadius: 15, borderWidth: 1.5, borderColor: CRAYON.ink },
  callText: { fontSize: 13, color: CRAYON.ink },
  photo: { ...StyleSheet.absoluteFillObject, borderRadius: 22, overflow: 'hidden' },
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
