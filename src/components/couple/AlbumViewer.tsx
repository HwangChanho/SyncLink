/**
 * AlbumViewer — 사진·그림 크게 보기 틀(2.0 사진 탭).
 *
 * 닫기 X · 한 줄 설명(날짜 등) · 가운데 내용 · (내가 올린 것만) 지우기. 지우기는 한 번 누르면 «한 번 더 누르면 지워요»로 바뀌고
 * 두 번째 누름에 지운다 — OS 확인창(Alert)은 웹에서 뜨지 않아 쓰지 않는다.
 */
import { useEffect, useState, type ReactNode } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';

export interface AlbumViewerProps {
  /** 보여 줄 것의 id — null 이면 닫힘 */
  itemKey: string | null;
  /** 왼쪽 위 한 줄 */
  caption: string;
  /** 지우기 버튼을 보일까(내가 올린 것) */
  canDelete: boolean;
  /** 지우는 중 */
  deleting: boolean;
  onClose: () => void;
  onDelete: () => void;
  /** 지우기 대신 아래에 둘 단추(받은 그림의 «답장») */
  action?: ReactNode;
  children: ReactNode;
}

export function AlbumViewer({ itemKey, caption, canDelete, deleting, onClose, onDelete, action, children }: AlbumViewerProps) {
  const { t } = useTranslation();
  // 모달 안의 SafeAreaView 는 여백을 0 으로 잡아 날짜·닫기가 시계와 겹친다 → 바깥(앱 화면)에서 읽은 값을 쓴다
  const insets = useSafeAreaInsets();
  // 지우기 한 번 누름 상태 — 다른 것을 열면 처음으로
  const [armed, setArmed] = useState(false);
  useEffect(() => { setArmed(false); }, [itemKey]);

  return (
    <Modal visible={itemKey != null} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.safe, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
          <View style={styles.top}>
            <Text style={styles.caption}>{caption}</Text>
            <Pressable onPress={onClose} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('couple.close')} testID="couple-photo-close">
              <Ionicons name="close" size={28} color="#FFFFFF" />
            </Pressable>
          </View>
          <View style={styles.content}>{children}</View>
          <View style={styles.bottom}>
            {canDelete ? (
              <Pressable
                onPress={() => (armed ? onDelete() : setArmed(true))}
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
            ) : action}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  // 불투명 — 반투명이면 뒤 화면 제목이 날짜와 겹쳐 비친다(웹 실기)
  backdrop: { flex: 1, backgroundColor: '#1E1A17' },
  safe: { flex: 1 },
  top: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 10 },
  caption: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 22, color: '#FFFFFF' },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center' },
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
