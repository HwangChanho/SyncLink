/**
 * 우리 사진 탭(2.0 단계 D · 시안 mock-more «우리 사진»).
 *
 * 화면: 제목 «우리 사진» + 장수 → 달별(최신 달 먼저) 줄에 걸린 폴라로이드 두 장씩(PhotoLine) → 오른쪽 아래 «+»(사진 올리기, 한 번에 10장까지).
 *   - 날짜 = 찍은 날(사진 정보) — 모르면 올린 날(lib/couplePhotoDates).
 *   - 누르면 크게 보기(PhotoViewer) — 내가 올린 사진은 아래에 메모를 쓰고, 지울 수 있다(083 정책).
 *   - 시안의 «달력 | 모아보기» 전환은 넣지 않았다 — 달력 보기는 캘린더 탭 날짜 칸이 맡는다(같은 사진을 두 곳에 두지 않음).
 *   - 머리줄의 «사진 | 그림» 으로 우리 낙서장(손글씨, CoupleDrawings)과 오간다. 알림·보내기 뒤에는 ?tab=drawings 로 바로 연다.
 *   - 무료는 둘이 합쳐 100장(087): 장수를 «12 / 100장»으로 보이고, 차면 «+» 가 결제 화면으로 간다. Pro 는 장수만.
 * 화면 원칙: 제목 한 줄 · 그림(사진)이 전부 · 주 버튼 하나(+).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, SectionList, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useTranslation } from 'react-i18next';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { FreeBannerAd } from '@/components/ads/FreeBannerAd';
import { Text } from '@/components/common/AppText';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { Polaroid } from '@/components/couple/Polaroid';
import { PER_LINE, PhotoLine } from '@/components/couple/PhotoLine';
import { PhotoViewer } from '@/components/couple/PhotoViewer';
import { PartnerTag } from '@/components/couple/PartnerTag';
import { AlbumTitle, type AlbumTab } from '@/components/couple/draw/AlbumTitle';
import { CoupleDrawings } from '@/components/couple/draw/CoupleDrawings';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { logError } from '@/lib/errorLogger';
import { recall, remember } from '@/lib/spaceCache';
import { groupByMonth } from '@/lib/couplePhotoDates';
import {
  COUPLE_PHOTO_FREE_LIMIT, deletePhoto, isPhotoLimitError, isPhotoUnreadableError, listPhotos, setPhotoCaption, uploadPhoto, type CouplePhoto,
} from '@/services/couplePhotoService';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';
import { useSubscriptionStore } from '@/stores/subscriptionStore';
import { withWait } from '@/stores/waitStore';
import { CoupleRetry } from '@/components/couple/CoupleRetry';
import { PhotosDemo } from '@/components/couple/demo/PhotosDemo';

/** 기둥 폭(연결·질문 화면과 같다) · 좌우 여백 */
const COLUMN_MAX = 480;
const SIDE = 20;
/** 한 번에 고를 수 있는 사진 수 */
const PICK_LIMIT = 10;

/** 무료 사진이 찼을 때 — 결제 화면(까닭 한 줄과 함께) */
const openPhotoPaywall = () => router.push('/subscription/paywall?from=photos');

/** 사진 거는 줄 하나 */
interface Row { key: string; photos: CouplePhoto[] }

/**
 * 달 제목 — 올해면 «12월», 다른 해면 «2025년 12월»(언어별 표기는 Intl 이 맡는다).
 * @param year   - 연
 * @param month  - 1~12
 * @param locale - 화면 언어
 */
function monthLabel(year: number, month: number, locale: string): string {
  const opts: Intl.DateTimeFormatOptions = year === new Date().getFullYear()
    ? { month: 'long' }
    : { year: 'numeric', month: 'long' };
  return new Intl.DateTimeFormat(locale, opts).format(new Date(year, month - 1, 1));
}

/**
 * 탭 입구 — 둘러보기(로그인 안 함)는 예시 화면, 커플을 못 읽었으면(오프라인 등) «다시 시도», 아니면 실제 화면.
 * (전에는 커플이 없으면 불러오기를 건너뛰어 스피너가 멈추지 않았다 — 12-21 확인)
 */
export default function PhotosScreenEntry() {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const spaceId = useCoupleStore((s) => s.couple?.spaceId);
  if (!isAuthenticated) return <PhotosDemo />;
  if (!spaceId) return <CoupleRetry />;
  return <Album key={spaceId} />;
}

/** 사진과 그림(낙서장) 중 하나 */
function Album() {
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<AlbumTab>('photos');
  // 그림·사진 알림이나 그림 보내기 뒤에 들어오면 그 칸으로. 읽은 뒤 지워야 다음에 같은 알림을 눌러도 다시 움직인다
  useEffect(() => {
    if (params.tab !== 'drawings' && params.tab !== 'photos') return;
    setTab(params.tab);
    router.setParams({ tab: undefined });
  }, [params.tab]);

  const title = <><AlbumTitle tab={tab} onChange={setTab} /><PartnerTag /></>;
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      {/* 사진 화면의 «+» 는 이 칸의 바닥 기준이라 아래 광고와 겹치지 않는다 */}
      <View style={styles.body}>
        {tab === 'photos' ? <PhotosScreen title={title} /> : <CoupleDrawings header={title} />}
      </View>
      <FreeBannerAd style={styles.ad} />
    </SafeAreaView>
  );
}

function PhotosScreen({ title }: { title: ReactNode }) {
  const { t, i18n } = useTranslation();
  const spaceId = useCoupleStore((s) => s.couple?.spaceId ?? null);
  const myId = useAuthStore((s) => s.user?.id ?? null);
  const isPro = useSubscriptionStore((s) => s.plan === 'pro');
  const { width } = useWindowDimensions();
  // 기둥 안쪽 폭 — 렌더 때마다 창 폭으로 잰다(모듈 최상단에서 재면 폴더블·Split View 에서 굳는다)
  const inner = Math.min(width, COLUMN_MAX) - SIDE * 2;
  // «+» 는 기둥 안쪽 오른쪽에(넓은 화면에서 화면 끝으로 밀려나지 않게)
  const fabRight = Math.max(SIDE, (width - COLUMN_MAX) / 2 + SIDE);

  // 전에 읽은 이 상대의 사진이 있으면 먼저 보인다(화면은 상대마다 새로 만들어진다)
  const [photos, setPhotos] = useState<CouplePhoto[]>(() => recall<CouplePhoto[]>('photos', spaceId) ?? []);
  const [phase, setPhase] = useState<'loading' | 'ready' | 'error'>(() => (recall('photos', spaceId) ? 'ready' : 'loading'));
  /** 사진을 고르거나 올리는 중 — 고르는 동안은 total 0 */
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null);
  /** 지금 이 탭을 보고 있나 */
  const focused = useRef(false);
  useFocusEffect(useCallback(() => {
    focused.current = true;
    return () => { focused.current = false; };
  }, []));
  /** 방금 올린 사진들(걸리면서 흔들린다) */
  const [fresh, setFresh] = useState<ReadonlySet<string>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);
  const [viewing, setViewing] = useState<CouplePhoto | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = useCallback(async () => {
    if (!spaceId) return;
    try {
      setPhotos(await listPhotos(spaceId));
      setPhase('ready');
    } catch {
      setPhase('error');
    }
  }, [spaceId]);

  useFocusEffect(useCallback(() => { void load(); }, [load]));

  // 지운 사진이 다음에 잠깐 다시 보이지 않게, 들고 있는 값도 화면과 맞춘다
  useEffect(() => { if (spaceId && phase === 'ready') remember('photos', spaceId, photos); }, [spaceId, phase, photos]);

  /** 더 올릴 수 있는 장수(Pro 는 제한 없음) */
  const room = isPro ? Infinity : Math.max(0, COUPLE_PHOTO_FREE_LIMIT - photos.length);

  /** 사진 고르기 → 차례로 올리기 → 다시 읽기. 무료 100장이 차면 결제 화면으로 */
  const handleAdd = useCallback(async () => {
    if (!spaceId || uploading) return;
    setNotice(null);
    if (room === 0) {
      openPhotoPaywall();
      return;
    }
    // 고른 뒤에도 iCloud 원본을 내려받느라 한참 걸릴 수 있다 → 그동안도 도는 표시를 보인다.
    // 웹은 뺀다 — 옛 브라우저는 파일 창을 취소해도 알려 주지 않아 계속 돌게 된다
    if (Platform.OS !== 'web') setUploading({ done: 0, total: 0 });
    let result: ImagePicker.ImagePickerResult;
    try {
      result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        selectionLimit: Math.min(PICK_LIMIT, room),
        quality: 1,      // 줄이기·압축은 서비스가 한 번만 한다
        exif: true,      // 찍은 날
        // iOS 가 HEIC 를 JPEG 로 바꿔서 준다 — 앱이 HEIC 를 직접 풀다가 멈추면 뒤 사진까지 다 막혔다(12-25)
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
    } catch (error) {
      // 사진함을 못 열었거나 고른 사진을 읽지 못함(iCloud 원본 내려받기 실패 등)
      void logError({ context: 'couple.photos.pick', error });
      setNotice(t('couple.p_pick_failed'));
      setUploading(null);
      return;
    }
    if (result.canceled || result.assets.length === 0) {
      setUploading(null);
      return;
    }
    const total = result.assets.length;
    const added: CouplePhoto[] = [];
    let failed = 0;
    /** 실패한 것 중 사진 파일을 읽지 못한 장수 */
    let unreadable = 0;
    let full = false;
    for (const asset of result.assets) {
      setUploading({ done: added.length + failed, total });
      try {
        added.push(await uploadPhoto(spaceId, { uri: asset.uri, width: asset.width, height: asset.height, exif: asset.exif ?? null }));
      } catch (error) {
        // 한도가 찼으면 남은 사진도 같은 결과라 멈춘다(그사이 상대가 채운 경우 포함)
        if (isPhotoLimitError(error)) {
          full = true;
          break;
        }
        void logError({ context: 'couple.photos.upload', error });
        failed += 1;
        if (isPhotoUnreadableError(error)) unreadable += 1;
      }
    }
    setFresh(new Set(added.map((p) => p.id)));
    await load();
    setUploading(null);
    // 모두 사진 파일 탓이면 «다른 사진으로», 하나라도 통신 탓이 섞이면 «인터넷 확인»
    if (failed > 0) setNotice(t(unreadable === failed ? 'couple.p_unreadable' : 'couple.p_failed', { count: failed }));
    else if (added.length > 1) setNotice(t('couple.p_hung', { count: added.length }));
    if (full) openPhotoPaywall();
    // 한 장이면 바로 크게 보인다 — 옛날 사진은 그달 줄에 걸려 화면에 안 보일 수 있고, 메모도 여기서 쓴다
    // 그사이 다른 탭으로 갔거나 다른 사진을 보고 있으면(메모를 쓰는 중일 수 있다) 끼어들지 않는다
    else if (failed === 0 && added.length === 1 && focused.current) setViewing((v) => v ?? added[0] ?? null);
  }, [spaceId, uploading, room, load, t]);

  /** 메모 쓰기·고치기·지우기. 실패하면 false(쓰던 창이 열린 채 알린다) */
  const handleCaption = useCallback(async (photo: CouplePhoto, text: string): Promise<boolean> => {
    try {
      const next = { ...photo, caption: await setPhotoCaption(photo.id, text) };
      setPhotos((list) => list.map((p) => (p.id === next.id ? next : p)));
      setViewing((v) => (v?.id === next.id ? next : v));
      return true;
    } catch (error) {
      void logError({ context: 'couple.photos.caption', error });
      return false;
    }
  }, []);

  /** 지우기(크게 보기에서 두 번 누름) */
  const handleDelete = useCallback((photo: CouplePhoto) => withWait(async () => {
    setDeleting(true);
    try {
      await deletePhoto(photo);
      setViewing(null);
      setPhotos((list) => list.filter((p) => p.id !== photo.id));
    } catch (error) {
      void logError({ context: 'couple.photos.delete', error });
      setViewing(null); // 크게 보기가 덮고 있으면 아래 안내가 보이지 않는다
      setNotice(t('couple.err_unknown'));
    } finally {
      setDeleting(false);
    }
  }), [t]);

  // 달별 묶음 → 두 장씩 한 줄
  const sections = useMemo(() => groupByMonth(photos).map((g) => {
    const rows: Row[] = [];
    g.items.forEach((photo, i) => {
      if (i % PER_LINE === 0) rows.push({ key: photo.id, photos: [] });
      rows[rows.length - 1]?.photos.push(photo);
    });
    return { key: g.key, title: monthLabel(g.year, g.month, i18n.language), data: rows };
  }), [photos, i18n.language]);

  const header = (
    <View style={styles.header}>
      {title}
      {photos.length > 0 && (
        <Text style={styles.count} testID="couple-photos-count">
          {isPro
            ? t('couple.p_count', { count: photos.length })
            : t('couple.p_count_free', { count: photos.length, limit: COUPLE_PHOTO_FREE_LIMIT })}
        </Text>
      )}
      {uploading && uploading.total > 0
        ? <Text style={styles.count} accessibilityLiveRegion="polite">{t('couple.p_uploading', { done: uploading.done + 1, total: uploading.total })}</Text>
        : notice && <Text style={styles.notice} accessibilityLiveRegion="polite" testID="couple-photos-notice">{notice}</Text>}
    </View>
  );

  return (
    <>
      {phase === 'loading' && <View style={styles.column}>{header}<ActivityIndicator color={CRAYON.coral} style={styles.loader} /></View>}

      {phase === 'error' && (
        <View style={styles.column}>
          {header}
          <View style={styles.center}>
            <Text style={styles.sub}>{t('couple.err_unknown')}</Text>
            <View style={styles.wideBtn}>
              <CrayonButton label={t('common.retry')} variant="secondary" onPress={() => { setPhase('loading'); void load(); }} />
            </View>
          </View>
        </View>
      )}

      {phase === 'ready' && photos.length === 0 && (
        <View style={styles.column}>
          {header}
          <View style={styles.center} testID="couple-photos-empty">
            <View style={styles.emptyArt}>
              <Polaroid size={104} tilt={-7} tape caption=" " />
              <View style={styles.emptyBack}>
                <Polaroid size={104} tilt={6} caption=" " emptyColors={[CRAYON.sky, CRAYON.butter]} />
              </View>
            </View>
            <Text style={styles.sub}>{t('couple.p_empty')}</Text>
            <View style={styles.wideBtn}>
              <CrayonButton label={t('couple.p_add')} onPress={() => { void handleAdd(); }} loading={uploading !== null} disabled={uploading !== null} testID="couple-photos-add-first" />
            </View>
          </View>
        </View>
      )}

      {phase === 'ready' && photos.length > 0 && (
        <SectionList
          sections={sections}
          keyExtractor={(row) => row.key}
          stickySectionHeadersEnabled={false}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={[styles.column, styles.listPad]}
          ListHeaderComponent={header}
          renderSectionHeader={({ section }) => <Text style={styles.month}>{section.title}</Text>}
          renderItem={({ item }) => (
            <PhotoLine
              width={inner}
              photos={item.photos.map((p) => ({
                id: p.id, url: p.url, cacheKey: p.storagePath, takenOn: p.takenOn, caption: p.caption,
                hint: p.uploadedBy === myId ? t('couple.p_memo') : undefined,
                fresh: fresh.has(p.id),
              }))}
              onOpen={(id) => setViewing(item.photos.find((p) => p.id === id) ?? null)}
            />
          )}
        />
      )}

      {/* 올리기 — 사진이 있을 때만 떠 있는 버튼(없을 때는 가운데 주 버튼) */}
      {phase === 'ready' && photos.length > 0 && (
        <Pressable
          onPress={() => { void handleAdd(); }}
          disabled={uploading !== null}
          accessibilityRole="button"
          accessibilityLabel={t('couple.p_add')}
          style={[styles.fab, { right: fabRight }]}
          testID="couple-photos-add"
        >
          {uploading ? <ActivityIndicator color={CRAYON.onCoral} /> : <Ionicons name="add" size={32} color={CRAYON.onCoral} />}
        </Pressable>
      )}

      <PhotoViewer
        photo={viewing}
        mine={viewing != null && viewing.uploadedBy === myId}
        deleting={deleting}
        onClose={() => setViewing(null)}
        onDelete={(p) => { void handleDelete(p); }}
        onCaption={handleCaption}
      />
    </>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CRAYON.paper },
  body: { flex: 1 },
  ad: { alignItems: 'center' },
  column: { width: '100%', maxWidth: COLUMN_MAX, alignSelf: 'center', paddingHorizontal: SIDE },
  listPad: { paddingBottom: 100 },
  header: { paddingTop: 12, paddingBottom: 4, gap: 2 },
  sub: { fontSize: 14, color: CRAYON.inkSub, textAlign: 'center' },
  count: { fontSize: 14, color: CRAYON.inkSub },
  notice: { fontSize: 14, color: CRAYON.ink },
  loader: { marginTop: 48 },
  center: { alignItems: 'center', gap: 18, marginTop: 64 },
  wideBtn: { width: '75%' },
  emptyArt: { width: 200, height: 160, alignItems: 'center', justifyContent: 'center' },
  emptyBack: { position: 'absolute', right: 0, top: 18, zIndex: -1 },
  month: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 24, color: CRAYON.ink, marginTop: 18, marginBottom: 8 },
  fab: {
    position: 'absolute', bottom: 18, width: 60, height: 60, borderRadius: 30, backgroundColor: CRAYON.coral,
    alignItems: 'center', justifyContent: 'center',
    shadowColor: CRAYON.ink, shadowOpacity: 0.22, shadowRadius: 8, shadowOffset: { width: 0, height: 3 }, elevation: 4,
  },
});
