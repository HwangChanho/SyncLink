/**
 * QuickTodoSheet — 날짜 카드 «+ 할 일»이 여는 작은 시트(2.0).
 *
 * 제목 한 줄만 적고 저장 — 날짜는 고른 날로 정해져 있다. 옛 플래너의 할 일 시트(메모·중요도·분류·첨부)는
 * 커플 화면 원칙(«글은 적게 · 한 번 누름»)에 비해 무거워 쓰지 않는다.
 * 저장이 끝나면 닫는다. 실패하면 열린 채로 한 줄 알림.
 */
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text, TextInput } from '@/components/common/AppText';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CRAYON } from '@/constants/coupleTheme';

export interface QuickTodoSheetProps {
  visible: boolean;
  /** 머리 날짜(«12월 20일 (일)») */
  dateLabel: string;
  onClose: () => void;
  /**
   * 저장. 성공하면 true(시트를 닫는다), 실패하면 false.
   * @param title - 다듬은 제목(빈 글자는 오지 않는다)
   */
  onSave: (title: string) => Promise<boolean>;
}

export function QuickTodoSheet({ visible, dateLabel, onClose, onSave }: QuickTodoSheetProps) {
  const { t } = useTranslation();
  const [title, setTitle] = useState('');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  // 열 때마다 비운다
  useEffect(() => {
    if (visible) { setTitle(''); setFailed(false); }
  }, [visible]);

  const trimmed = title.trim();
  const save = async () => {
    if (!trimmed || saving) return;
    setSaving(true);
    setFailed(false);
    const ok = await onSave(trimmed);
    setSaving(false);
    if (ok) onClose(); else setFailed(true);
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel={t('common.close')} />
        <View style={styles.sheet} testID="couple-cal-todo-sheet">
          <Text style={styles.head}>{`${dateLabel} · ${t('couple.c_todo')}`}</Text>
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder={t('couple.c_todo_placeholder')}
            placeholderTextColor={CRAYON.inkSub}
            style={styles.input}
            autoFocus
            returnKeyType="done"
            onSubmitEditing={() => { void save(); }}
            maxLength={200}
            testID="couple-cal-todo-input"
          />
          {failed && <Text style={styles.error}>{t('couple.err_unknown')}</Text>}
          <CrayonButton
            label={t('common.save')}
            onPress={() => { void save(); }}
            disabled={!trimmed}
            loading={saving}
            testID="couple-cal-todo-save"
          />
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
    paddingHorizontal: 20, paddingTop: 20, paddingBottom: 32, gap: 14,
    width: '100%', maxWidth: 480, alignSelf: 'center',
  },
  head: { fontSize: 15, fontWeight: '700', color: CRAYON.ink },
  input: {
    borderWidth: 2, borderColor: CRAYON.ink, borderRadius: 14, backgroundColor: CRAYON.card,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: CRAYON.ink,
  },
  error: { fontSize: 13, color: CRAYON.danger },
});
