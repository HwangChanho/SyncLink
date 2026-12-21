/**
 * CrayonSheet — 아래에서 올라오는 크레용 시트 틀(12-21, 시트마다 따로 그리던 바탕·모서리·여백을 모음).
 *   - 바깥을 누르거나 뒤로 가기를 하면 닫힌다
 *   - 입력칸이 있어도 키보드만큼 올라간다(iOS)
 *   - 넓은 화면에서는 폭 480 가운데
 */
import { type ReactNode } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { CRAYON } from '@/constants/coupleTheme';

export interface CrayonSheetProps {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
  testID?: string | undefined;
}

export function CrayonSheet({ visible, onClose, children, testID }: CrayonSheetProps) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={t('common.close')} />
        <View style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 12) + 16 }]} testID={testID}>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(30,26,23,0.35)' },
  sheet: {
    backgroundColor: CRAYON.paper, borderTopLeftRadius: 24, borderTopRightRadius: 24,
    paddingHorizontal: 20, paddingTop: 22, gap: 14,
    width: '100%', maxWidth: 480, maxHeight: '88%', alignSelf: 'center',
  },
});
