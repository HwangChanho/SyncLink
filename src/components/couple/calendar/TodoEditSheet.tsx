/**
 * TodoEditSheet — 할 일을 누르면 여는 시트: 제목·날짜 고치기 · 일정으로 바꾸기 · 지우기(12-30).
 * 저장·지우기가 끝나면 닫고, 실패하면 열린 채로 한 줄 알린다(쓴 글은 그대로).
 */
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { NO_WEB_OUTLINE, Text, TextInput } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonSheet } from '@/components/couple/CrayonSheet';
import { WhenRow } from '@/components/couple/event/WhenRow';
import { CRAYON, SETTINGS_CARD } from '@/constants/coupleTheme';
import type { Todo } from '@/types';

export interface TodoEditSheetProps {
  /** 고칠 할 일 — 시트를 열 때마다 key 를 바꿔 새로 그린다 */
  todo: Todo;
  onClose: () => void;
  /** 저장. 성공하면 true */
  onSave: (title: string, date: Date) => Promise<boolean>;
  /** 지우기. 성공하면 true */
  onDelete: () => Promise<boolean>;
  /** 지금 적힌 제목·날짜로 일정 만들기 화면을 연다 */
  onMakeEvent: (title: string, date: Date) => void;
}

export function TodoEditSheet({ todo, onClose, onSave, onDelete, onMakeEvent }: TodoEditSheetProps) {
  const { t } = useTranslation();
  const [title, setTitle] = useState(todo.title);
  const [date, setDate] = useState(() => todo.dueAt ?? todo.dueDate ?? new Date());
  const [busy, setBusy] = useState<'save' | 'delete' | null>(null);
  const [failed, setFailed] = useState(false);
  const trimmed = title.trim();

  /** 서버 일을 하고 성공하면 닫는다 */
  const run = async (kind: 'save' | 'delete', work: () => Promise<boolean>) => {
    if (busy) return;
    setBusy(kind);
    setFailed(false);
    const ok = await work();
    setBusy(null);
    if (ok) onClose(); else setFailed(true);
  };

  return (
    <CrayonSheet visible onClose={onClose} testID="couple-cal-todo-edit">
      <Text style={styles.head}>{t('couple.c_todo_edit')}</Text>
      <TextInput
        value={title}
        onChangeText={setTitle}
        placeholder={t('couple.c_todo_placeholder')}
        placeholderTextColor={CRAYON.inkSub}
        accessibilityLabel={t('couple.c_todo_edit')}
        style={[styles.input, NO_WEB_OUTLINE]}
        maxLength={200}
        returnKeyType="done"
        testID="couple-cal-todo-edit-title"
      />
      <CrayonBox seed={34} style={SETTINGS_CARD}>
        <WhenRow label={t('couple.c_todo_date')} value={date} allDay onPick={setDate} last testID="couple-cal-todo-edit-date" />
      </CrayonBox>
      {failed && <Text style={styles.error}>{t('couple.err_unknown')}</Text>}
      <CrayonButton
        label={t('common.save')}
        onPress={() => { void run('save', () => onSave(trimmed, date)); }}
        disabled={trimmed === '' || busy === 'delete'}
        loading={busy === 'save'}
        testID="couple-cal-todo-edit-save"
      />
      <CrayonButton
        label={t('couple.c_todo_to_event')}
        variant="secondary"
        onPress={() => onMakeEvent(trimmed || todo.title, date)}
        disabled={busy !== null}
        testID="couple-cal-todo-to-event"
      />
      <View style={styles.center}>
        <Pressable
          onPress={() => { void run('delete', onDelete); }}
          disabled={busy !== null}
          style={styles.delete}
          accessibilityRole="button"
          testID="couple-cal-todo-delete"
        >
          <Text style={styles.deleteText}>{t(busy === 'delete' ? 'common.wait' : 'common.delete')}</Text>
        </Pressable>
      </View>
    </CrayonSheet>
  );
}

const styles = StyleSheet.create({
  head: { fontSize: 15, fontWeight: '700', color: CRAYON.ink },
  input: {
    borderWidth: 2, borderColor: CRAYON.ink, borderRadius: 14, backgroundColor: CRAYON.card,
    paddingHorizontal: 14, paddingVertical: 12, fontSize: 16, color: CRAYON.ink,
  },
  error: { fontSize: 13, color: CRAYON.danger },
  center: { alignItems: 'center' },
  delete: { minHeight: 44, minWidth: 88, alignItems: 'center', justifyContent: 'center' },
  deleteText: { fontSize: 15, color: CRAYON.danger },
});
