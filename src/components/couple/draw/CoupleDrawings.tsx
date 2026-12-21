/**
 * CoupleDrawings — 우리 낙서장(사진 탭의 «그림» 칸 · 시안 mock-draw ④).
 *
 * 주고받은 그림을 최신순 두 줄로. 누르면 크게 — 받은 그림이면 «답장», 내 그림이면 지우기.
 * 오른쪽 아래 연필 = 새로 그리기. 상대가 아직 없으면 연필 대신 «부르기»(보낼 사람이 없다).
 */
import { useCallback, useState, type ReactNode } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { AlbumViewer } from '@/components/couple/AlbumViewer';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CRAYON } from '@/constants/coupleTheme';
import { useCoupleCall } from '@/hooks/useCoupleCall';
import { deleteDrawing, listDrawings, type CoupleDrawing } from '@/services/coupleDrawingService';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';
import { DrawingView } from './DrawingView';
import { DrawFab } from './DrawFab';

const COLUMN_MAX = 480;
const SIDE = 20;
const GAP = 12;

const openCanvas = () => router.push('/couple/draw');

export function CoupleDrawings({ header }: { header: ReactNode }) {
  const { t, i18n } = useTranslation();
  const spaceId = useCoupleStore((s) => s.couple?.spaceId ?? null);
  const partner = useCoupleStore((s) => s.couple?.partner ?? null);
  const me = useAuthStore((s) => s.user);
  const call = useCoupleCall();
  const { width } = useWindowDimensions();
  const cell = Math.floor((Math.min(width, COLUMN_MAX) - SIDE * 2 - GAP) / 2);

  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>('loading');
  const [drawings, setDrawings] = useState<CoupleDrawing[]>([]);
  const [viewing, setViewing] = useState<CoupleDrawing | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!spaceId) return;
    try {
      setDrawings(await listDrawings(spaceId));
      setPhase('ready');
    } catch {
      setPhase('error');
    }
  }, [spaceId]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  /** 끝까지 내리면 더 앞의 그림을 잇는다 */
  const loadMore = useCallback(async () => {
    const last = drawings[drawings.length - 1];
    // 한 쪽(100장)이 덜 찼으면 뒤가 없다
    if (!spaceId || !last || drawings.length % 100 !== 0) return;
    const more = await listDrawings(spaceId, last.createdAt).catch(() => []);
    if (more.length > 0) setDrawings((list) => [...list, ...more]);
  }, [spaceId, drawings]);

  const remove = useCallback(async (drawing: CoupleDrawing) => {
    setDeleting(true);
    try {
      await deleteDrawing(drawing.id);
      setDrawings((list) => list.filter((d) => d.id !== drawing.id));
    } catch {
      setNotice(t('couple.err_unknown'));
    } finally {
      setDeleting(false);
      setViewing(null);
    }
  }, [t]);

  const isMine = (d: CoupleDrawing) => d.senderId === me?.id;
  const whoOf = (d: CoupleDrawing) => (isMine(d) ? (me?.nickname || t('couple.me')) : (partner?.nickname || t('couple.q_partner_default')));
  const dayOf = (d: CoupleDrawing) => new Intl.DateTimeFormat(i18n.language, { month: 'numeric', day: 'numeric' }).format(new Date(d.createdAt));

  const top = (
    <View style={styles.header}>
      {header}
      {notice && <Text style={styles.notice}>{notice}</Text>}
    </View>
  );

  if (phase !== 'ready' || drawings.length === 0) {
    return (
      <View style={styles.column}>
        {top}
        {phase === 'loading' && <ActivityIndicator color={CRAYON.coral} style={styles.loader} />}
        {phase === 'error' && (
          <View style={styles.center}>
            <Text style={styles.sub}>{t('couple.err_unknown')}</Text>
            <View style={styles.wideBtn}>
              <CrayonButton label={t('common.retry')} variant="secondary" onPress={() => { setPhase('loading'); void load(); }} />
            </View>
          </View>
        )}
        {phase === 'ready' && (
          <View style={styles.center} testID="couple-drawings-empty">
            <View style={styles.card}><DrawingView strokes={SAMPLE} size={150} /></View>
            <View style={styles.wideBtn}>
              {partner
                ? <CrayonButton label={t('couple.d_first')} onPress={openCanvas} testID="couple-drawings-first" />
                : <CrayonButton label={t('couple.call')} onPress={() => { void call(); }} testID="couple-drawings-call" />}
            </View>
          </View>
        )}
      </View>
    );
  }

  return (
    <>
      <FlatList
        data={drawings}
        key="drawings-2"
        numColumns={2}
        keyExtractor={(d) => d.id}
        contentContainerStyle={[styles.column, styles.listPad]}
        columnWrapperStyle={styles.pair}
        ListHeaderComponent={top}
        showsVerticalScrollIndicator={false}
        onEndReached={() => { void loadMore(); }}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => setViewing(item)}
            style={[styles.card, { width: cell }]}
            accessibilityRole="imagebutton"
            accessibilityLabel={`${whoOf(item)} ${dayOf(item)}`}
            testID="couple-drawing-cell"
          >
            <DrawingView strokes={item.strokes} size={cell} />
            <View style={styles.meta}>
              <View style={[styles.dot, { backgroundColor: isMine(item) ? CRAYON.coral : CRAYON.sky }]} />
              <Text style={styles.who} numberOfLines={1}>{whoOf(item)}</Text>
              <Text style={styles.sub}>{dayOf(item)}</Text>
            </View>
          </Pressable>
        )}
      />
      {partner && <DrawFab onPress={openCanvas} />}
      <AlbumViewer
        itemKey={viewing?.id ?? null}
        caption={viewing ? `${whoOf(viewing)} · ${dayOf(viewing)}` : ''}
        canDelete={viewing != null && isMine(viewing)}
        deleting={deleting}
        onClose={() => setViewing(null)}
        onDelete={() => { if (viewing) void remove(viewing); }}
        action={partner && (
          <View style={styles.reply}>
            <CrayonButton label={t('couple.d_reply')} onPress={() => { setViewing(null); openCanvas(); }} testID="couple-drawing-reply" />
          </View>
        )}
      >
        {viewing && (
          <View style={styles.big}><DrawingView strokes={viewing.strokes} size={Math.min(width - 32, COLUMN_MAX)} /></View>
        )}
      </AlbumViewer>
    </>
  );
}

/** 빈 낙서장의 본보기 — 크레용 하트와 반짝이 */
const SAMPLE = [
  { c: 1, w: 2, p: [500, 780, 330, 610, 250, 470, 270, 340, 380, 290, 470, 330, 500, 400, 530, 330, 620, 290, 730, 340, 750, 470, 670, 610, 500, 780] },
  { c: 2, w: 1, p: [170, 300, 110, 270] },
  { c: 2, w: 1, p: [160, 420, 90, 430] },
  { c: 2, w: 1, p: [830, 300, 890, 270] },
  { c: 2, w: 1, p: [840, 420, 910, 430] },
];

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: COLUMN_MAX, alignSelf: 'center', paddingHorizontal: SIDE },
  listPad: { paddingBottom: 100 },
  header: { paddingTop: 12, paddingBottom: 14, gap: 4 },
  pair: { gap: GAP, marginBottom: GAP },
  card: { backgroundColor: CRAYON.card, borderRadius: 18, overflow: 'hidden' },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingBottom: 10 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  who: { flex: 1, fontSize: 13, color: CRAYON.ink },
  sub: { fontSize: 13, color: CRAYON.inkSub, textAlign: 'center' },
  notice: { fontSize: 13, color: CRAYON.danger },
  loader: { marginTop: 48 },
  center: { alignItems: 'center', gap: 22, marginTop: 56 },
  wideBtn: { width: '75%' },
  reply: { width: 220 },
  big: { backgroundColor: CRAYON.card, borderRadius: 24, overflow: 'hidden' },
});
