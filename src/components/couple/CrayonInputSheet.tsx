/**
 * CrayonInputSheet — 한 줄만 적고 저장하는 작은 아래 시트(2.0 크레용).
 *
 * 쓰는 곳: 사진 메모 · 캘린더 «+ 할 일»(QuickTodoSheet) · 마이 «내 이름 고치기».
 * 커플 화면 원칙(«글은 적게 · 한 번 누름»)에 맞춰 머리 한 줄 + 입력칸 + 저장 버튼만 둔다.
 * 저장이 끝나면 닫고, 실패하면 열린 채로 한 줄 알림(쓴 글은 그대로).
 */
import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text, TextInput } from '@/components/common/AppText';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonSheet } from '@/components/couple/CrayonSheet';
import { CRAYON } from '@/constants/coupleTheme';
import { useSheetFocus } from '@/hooks/useSheetFocus';

export interface CrayonInputSheetProps {
  visible: boolean;
  /** 머리 한 줄(«12월 20일 (일) · 할 일», «내 이름») */
  title: string;
  /** 빈 칸 안내 글 */
  placeholder: string;
  /** 열 때 채워 둘 값(없으면 빈 칸) */
  initialValue?: string | undefined;
  /** 최대 글자 수(기본 200) */
  maxLength?: number | undefined;
  /** 비우고 저장할 수 있나(있던 글을 지우기) */
  allowEmpty?: boolean | undefined;
  onClose: () => void;
  /**
   * 저장. 성공하면 true(시트를 닫는다), 실패하면 false.
   * @param value - 앞뒤 공백을 다듬은 값(allowEmpty 가 아니면 빈 글자는 오지 않는다)
   */
  onSave: (value: string) => Promise<boolean>;
  /** 시트·입력칸·저장 버튼 testID */
  testID?: string | undefined;
  inputTestID?: string | undefined;
  saveTestID?: string | undefined;
}

export function CrayonInputSheet({
  visible, title, placeholder, initialValue = '', maxLength = 200, allowEmpty = false, onClose, onSave, testID, inputTestID, saveTestID,
}: CrayonInputSheetProps) {
  const { t } = useTranslation();
  const [value, setValue] = useState(initialValue);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const focus = useSheetFocus();

  // 열 때마다 처음 값으로 되돌린다(닫았다 다시 열면 쓰다 만 글이 남지 않게)
  useEffect(() => {
    if (visible) { setValue(initialValue); setFailed(false); }
  }, [visible, initialValue]);

  const trimmed = value.trim();
  const save = async () => {
    if ((!trimmed && !allowEmpty) || saving) return;
    setSaving(true);
    setFailed(false);
    const ok = await onSave(trimmed);
    setSaving(false);
    if (ok) onClose(); else setFailed(true);
  };

  return (
    <CrayonSheet visible={visible} onClose={onClose} onShown={focus.onShown} testID={testID}>
      <Text style={styles.head}>{title}</Text>
      <TextInput
        ref={focus.input}
        value={value}
        onChangeText={setValue}
        placeholder={placeholder}
        placeholderTextColor={CRAYON.inkSub}
        style={styles.input}
        autoFocus={focus.autoFocus}
        returnKeyType="done"
        onSubmitEditing={() => { void save(); }}
        maxLength={maxLength}
        testID={inputTestID}
      />
      {failed && <Text style={styles.error}>{t('couple.err_unknown')}</Text>}
      <CrayonButton
        label={t('common.save')}
        onPress={() => { void save(); }}
        disabled={!trimmed && !allowEmpty}
        loading={saving}
        testID={saveTestID}
      />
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
});
