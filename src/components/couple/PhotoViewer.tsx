/**
 * PhotoViewer — 커플 사진 크게 보기(2.0 사진 탭).
 *
 * 닫기 X · 찍은 날 · (내가 올린 사진만) 지우기. 지우기는 한 번 누르면 «한 번 더 누르면 지워요»로 바뀌고
 * 두 번째 누름에 지운다 — OS 확인창(Alert)은 웹에서 뜨지 않아 쓰지 않는다.
 */
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import type { CouplePhoto } from '@/services/couplePhotoService';

export interface PhotoViewerProps {
  /** 보여 줄 사진 — null 이면 닫힘 */
  photo: CouplePhoto | null;
  /** 지우기 버튼을 보일까(내가 올린 사진) */
  canDelete: boolean;
  /** 지우는 중 */
  deleting: boolean;
  onClose: () => void;
  onDelete: (photo: CouplePhoto) => void;
}

export function PhotoViewer({ photo, canDelete, deleting, onClose, onDelete }: PhotoViewerProps) {
  const { t } = useTranslation();
  const { width, height } = useWindowDimensions();
  // 지우기 한 번 누름 상태 — 다른 사진을 열면 처음으로
  const [armed, setArmed] = useState(false);
  useEffect(() => { setArmed(false); }, [photo?.id]);

  return (
    <Modal visible={photo != null} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <SafeAreaView style={styles.safe} edges={['top', 'bottom']}>
          <View style={styles.top}>
            <Text style={styles.date}>{photo?.takenOn.replace(/-/g, '. ') ?? ''}</Text>
            <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('couple.close')} testID="couple-photo-close">
              <Ionicons name="close" size={28} color="#FFFFFF" />
            </Pressable>
          </View>

          {photo?.url ? (
            <Image
              source={{ uri: photo.url, cacheKey: photo.storagePath }}
              style={{ flex: 1, width: Math.min(width, 900), maxHeight: height * 0.78, alignSelf: 'center' }}
              contentFit="contain"
              accessibilityIgnoresInvertColors
            />
          ) : <View style={{ flex: 1 }} />}

          <View style={styles.bottom}>
            {canDelete && photo && (
              <Pressable
                onPress={() => (armed ? onDelete(photo) : setArmed(true))}
                disabled={deleting}
                hitSlop={10}
                accessibilityRole="button"
                style={[styles.deleteBtn, armed && styles.deleteArmed, deleting && styles.dim]}
                testID="couple-photo-delete"
              >
                <Ionicons name="trash-outline" size={18} color={armed ? '#FFFFFF' : CRAYON.danger} />
                <Text style={[styles.deleteText, armed && styles.deleteTextArmed]}>
                  {armed ? t('couple.p_delete_confirm') : t('couple.p_delete')}
                </Text>
              </Pressable>
            )}
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  // 불투명 — 반투명이면 뒤 화면 제목이 날짜와 겹쳐 비친다(웹 실기)
  backdrop: { flex: 1, backgroundColor: '#1E1A17' },
  safe: { flex: 1 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 10 },
  date: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 22, color: '#FFFFFF' },
  bottom: { alignItems: 'center', paddingVertical: 16, minHeight: 72 },
  deleteBtn: {
    flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 18, height: 44, borderRadius: 22,
    backgroundColor: '#FFFFFF',
  },
  deleteArmed: { backgroundColor: CRAYON.danger },
  deleteText: { fontSize: 15, color: CRAYON.danger, fontWeight: '700' },
  deleteTextArmed: { color: '#FFFFFF' },
  dim: { opacity: 0.55 },
});
