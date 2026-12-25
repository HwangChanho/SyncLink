/**
 * DrawPhotoSheet — 그림의 바탕 고르기: 새 사진 올리기 · 빈 종이 · 둘의 사진첩(103).
 *
 * 올린 사진은 사진첩에도 걸린다 — 상대가 같은 사진을 봐야 하고, 낙서장에서도 계속 보여야 한다.
 */
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, useWindowDimensions } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonSheet } from '@/components/couple/CrayonSheet';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { logError } from '@/lib/errorLogger';
import { isPhotoLimitError, isPhotoUnreadableError, listPhotos, uploadPhoto, type CouplePhoto } from '@/services/couplePhotoService';

/** 한 번에 보여 줄 사진 수 — 그 앞의 것은 사진 탭에서 본다 */
const LIMIT = 60;
const COLUMNS = 3;
const GAP = 8;

export interface DrawPhotoSheetProps {
  visible: boolean;
  spaceId: string;
  /** 지금 바탕이 사진인가(«빈 종이» 칸을 보일까) */
  hasPhoto: boolean;
  /** 고름. null = 빈 종이 */
  onPick: (photo: CouplePhoto | null) => void;
  /** 무료 사진 수가 찼음 */
  onFull: () => void;
  onClose: () => void;
}

type Tile = 'add' | 'none' | CouplePhoto;

export function DrawPhotoSheet({ visible, spaceId, hasPhoto, onPick, onFull, onClose }: DrawPhotoSheetProps) {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const cell = Math.floor((Math.min(width, 480) - 40 - GAP * (COLUMNS - 1)) / COLUMNS);
  const [photos, setPhotos] = useState<CouplePhoto[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) return;
    setNotice(null);
    listPhotos(spaceId, LIMIT).then(setPhotos).catch(() => {
      setPhotos((list) => list ?? []);
      setNotice(t('couple.err_unknown'));
    });
  }, [visible, spaceId, t]);

  const add = useCallback(async () => {
    setNotice(null);
    let picked: ImagePicker.ImagePickerResult;
    try {
      picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 1,
        exif: true,
        // 사진 탭과 같은 까닭 — HEIC 를 앱이 직접 풀다가 멈춘 일이 있다(12-25)
        preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      });
    } catch (error) {
      void logError({ context: 'couple.draw.pick', error });
      setNotice(t('couple.p_pick_failed'));
      return;
    }
    const asset = picked.canceled ? null : picked.assets[0];
    if (!asset) return;
    setAdding(true);
    try {
      onPick(await uploadPhoto(spaceId, { uri: asset.uri, width: asset.width, height: asset.height, exif: asset.exif ?? null }));
    } catch (error) {
      if (isPhotoLimitError(error)) { onFull(); return; }
      void logError({ context: 'couple.draw.upload', error });
      setNotice(t(isPhotoUnreadableError(error) ? 'couple.p_unreadable' : 'couple.p_failed', { count: 1 }));
    } finally {
      setAdding(false);
    }
  }, [spaceId, onPick, onFull, t]);

  const tiles: Tile[] = ['add', ...(hasPhoto ? ['none' as const] : []), ...(photos ?? [])];
  const box = { width: cell, height: cell };

  return (
    <CrayonSheet visible={visible} onClose={onClose} testID="couple-draw-photos">
      <Text style={styles.title} accessibilityRole="header">{t('couple.d_photo')}</Text>
      {notice && <Text style={styles.notice}>{notice}</Text>}
      <FlatList
        data={tiles}
        numColumns={COLUMNS}
        keyExtractor={(tile) => (typeof tile === 'string' ? tile : tile.id)}
        columnWrapperStyle={styles.row}
        contentContainerStyle={styles.list}
        showsVerticalScrollIndicator={false}
        ListFooterComponent={photos ? null : <ActivityIndicator color={CRAYON.coral} />}
        renderItem={({ item }) => {
          if (item === 'add') {
            return (
              <Pressable onPress={() => { void add(); }} disabled={adding} style={[styles.tile, box]} accessibilityRole="button" testID="couple-draw-photo-add">
                {adding ? <ActivityIndicator color={CRAYON.coral} /> : <Ionicons name="add" size={28} color={CRAYON.ink} />}
                <Text style={styles.label} numberOfLines={2}>{t('couple.d_photo_add')}</Text>
              </Pressable>
            );
          }
          if (item === 'none') {
            return (
              <Pressable onPress={() => onPick(null)} disabled={adding} style={[styles.tile, box]} accessibilityRole="button" testID="couple-draw-photo-none">
                <Ionicons name="document-outline" size={24} color={CRAYON.ink} />
                <Text style={styles.label} numberOfLines={2}>{t('couple.d_photo_none')}</Text>
              </Pressable>
            );
          }
          return (
            <Pressable
              onPress={() => onPick(item)}
              disabled={adding}
              style={[styles.photo, box]}
              accessibilityRole="imagebutton"
              accessibilityLabel={item.caption ?? item.takenOn}
              testID="couple-draw-photo"
            >
              {item.url && <Image source={{ uri: item.url, cacheKey: item.storagePath }} style={box} contentFit="cover" accessibilityIgnoresInvertColors />}
            </Pressable>
          );
        }}
      />
    </CrayonSheet>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 24, color: CRAYON.ink },
  notice: { fontSize: 13, color: CRAYON.danger },
  list: { gap: GAP, paddingBottom: 8 },
  row: { gap: GAP },
  tile: {
    alignItems: 'center', justifyContent: 'center', gap: 4, padding: 6, borderRadius: 14,
    borderWidth: 1.5, borderStyle: 'dashed', borderColor: CRAYON.inkSub,
  },
  label: { fontSize: 13, color: CRAYON.ink, textAlign: 'center' },
  photo: { borderRadius: 14, overflow: 'hidden', backgroundColor: CRAYON.divider },
});
