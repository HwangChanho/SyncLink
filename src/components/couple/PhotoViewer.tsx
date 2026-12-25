/**
 * PhotoViewer — 커플 사진 크게 보기(틀은 AlbumViewer). 폴라로이드 한 장과 아래 메모.
 * 내가 올린 사진이면 메모를 눌러 쓰고 고치고(비우면 지워진다), 사진을 지울 수 있다.
 */
import { useState } from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { PHOTO_CAPTION_MAX, type CouplePhoto } from '@/services/couplePhotoService';
import { AlbumViewer } from './AlbumViewer';
import { CrayonInputSheet } from './CrayonInputSheet';

/** 흰 테두리 두께 · 넓은 화면에서 폴라로이드 최대 폭 */
const BORDER = 12;
const MAX_WIDTH = 640;

export interface PhotoViewerProps {
  /** 보여 줄 사진 — null 이면 닫힘 */
  photo: CouplePhoto | null;
  /** 내가 올린 사진(메모·지우기) */
  mine: boolean;
  /** 지우는 중 */
  deleting: boolean;
  onClose: () => void;
  onDelete: (photo: CouplePhoto) => void;
  /** 메모 저장(빈 글 = 지우기). 성공하면 true */
  onCaption: (photo: CouplePhoto, caption: string) => Promise<boolean>;
}

export function PhotoViewer({ photo, mine, deleting, onClose, onDelete, onCaption }: PhotoViewerProps) {
  return (
    <AlbumViewer
      itemKey={photo?.id ?? null}
      caption={photo?.takenOn.replace(/-/g, '. ') ?? ''}
      canDelete={mine}
      deleting={deleting}
      onClose={onClose}
      onDelete={() => { if (photo) onDelete(photo); }}
    >
      {photo?.url && <BigPolaroid key={photo.id} photo={photo} url={photo.url} mine={mine} onCaption={onCaption} />}
    </AlbumViewer>
  );
}

function BigPolaroid({ photo, url, mine, onCaption }: Pick<PhotoViewerProps, 'mine' | 'onCaption'> & { photo: CouplePhoto; url: string }) {
  const { t } = useTranslation();
  const { width, height } = useWindowDimensions();
  // 사진 비율(가로/세로) — 자르지 않고 다 보이게 틀을 사진에 맞춘다
  const [ratio, setRatio] = useState(1);
  const [writing, setWriting] = useState(false);
  const w = Math.floor(Math.min(Math.min(width - 32, MAX_WIDTH) - BORDER * 2, height * 0.6 * ratio));

  const note = (
    <View style={[styles.note, { width: w }]}>
      <Text style={[styles.noteText, !photo.caption && styles.faint]}>{photo.caption ?? (mine ? t('couple.p_memo') : ' ')}</Text>
      {mine && <Ionicons name="pencil" size={16} color={CRAYON.inkSub} />}
    </View>
  );
  return (
    <View style={styles.frame}>
      <Image
        source={{ uri: url, cacheKey: photo.storagePath }}
        style={{ width: w, height: Math.floor(w / ratio) }}
        contentFit="cover"
        onLoad={({ source }) => { if (source.width > 0 && source.height > 0) setRatio(source.width / source.height); }}
        accessibilityIgnoresInvertColors
      />
      {mine ? (
        <Pressable
          onPress={() => setWriting(true)}
          style={({ pressed }) => pressed && styles.pressed}
          accessibilityRole="button"
          accessibilityLabel={`${t('couple.p_memo')}${photo.caption ? `, ${photo.caption}` : ''}`}
          testID="couple-photo-memo"
        >
          {note}
        </Pressable>
      ) : note}
      {/* 크게 보기도 창이라, 그 안에서 열어야 위에 뜬다 */}
      <CrayonInputSheet
        visible={writing}
        title={t('couple.p_memo')}
        placeholder={t('couple.p_memo_placeholder')}
        initialValue={photo.caption ?? ''}
        maxLength={PHOTO_CAPTION_MAX}
        allowEmpty={photo.caption !== null}
        onClose={() => setWriting(false)}
        onSave={(value) => onCaption(photo, value)}
        testID="couple-photo-memo-sheet"
        inputTestID="couple-photo-memo-input"
        saveTestID="couple-photo-memo-save"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { backgroundColor: '#FFFFFF', padding: BORDER, paddingBottom: 4, borderRadius: 6 },
  note: { minHeight: 56, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 8 },
  noteText: { flexShrink: 1, fontFamily: CRAYON_DISPLAY_FONT, fontSize: 22, color: CRAYON.ink, textAlign: 'center' },
  faint: { color: CRAYON.inkSub },
  pressed: { opacity: 0.6 },
});
