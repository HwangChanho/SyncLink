/**
 * CrayonInputSheet — 한 줄만 적고 저장하는 작은 아래 시트(2.0 크레용).
 *
 * 쓰는 곳: 캘린더 «+ 할 일»(QuickTodoSheet) · 마이 «내 이름 고치기».
 * 커플 화면 원칙(«글은 적게 · 한 번 누름»)에 맞춰 머리 한 줄 + 입력칸 + 저장 버튼만 둔다.
 * 저장이 끝나면 닫고, 실패하면 열린 채로 한 줄 알림(쓴 글은 그대로).
 */
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text, TextInput } from '@/components/common/AppText';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonSheet } from '@/components/couple/CrayonSheet';
import { CRAYON } from '@/constants/coupleTheme';

/**
 * Android 는 시트 창이 초점을 받기 전에 커서를 주면(autoFocus) 커서만 깜빡이고 자판이 안 올라온다.
 * 초점을 받은 때를 알려 주는 이벤트가 없어, 시트가 다 올라올 만큼 기다렸다가 준다.
 */
const IS_ANDROID = Platform.OS === 'android';
const ANDROID_FOCUS_DELAY_MS = 400;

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
  onClose: () => void;
  /**
   * 저장. 성공하면 true(시트를 닫는다), 실패하면 false.
   * @param value - 앞뒤 공백을 다듬은 값(빈 글자는 오지 않는다)
   */
  onSave: (value: string) => Promise<boolean>;
  /** 시트·입력칸·저장 버튼 testID */
  testID?: string | undefined;
  inputTestID?: string | undefined;
  saveTestID?: string | undefined;
}

export function CrayonInputSheet({
  visible, title, placeholder, initialValue = '', maxLength = 200, onClose, onSave, testID, inputTestID, saveTestID,
}: CrayonInputSheetProps) {
  const { t } = useTranslation();
  const [value, setValue] = useState(initialValue);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const input = useRef<TextInput>(null);

  // 열 때마다 처음 값으로 되돌린다(닫았다 다시 열면 쓰다 만 글이 남지 않게)
  useEffect(() => {
    if (visible) { setValue(initialValue); setFailed(false); }
  }, [visible, initialValue]);

  const trimmed = value.trim();
  const save = async () => {
    if (!trimmed || saving) return;
    setSaving(true);
    setFailed(false);
    const ok = await onSave(trimmed);
    setSaving(false);
    if (ok) onClose(); else setFailed(true);
  };

  return (
    <CrayonSheet visible={visible} onClose={onClose} onShown={IS_ANDROID ? () => setTimeout(() => input.current?.focus(), ANDROID_FOCUS_DELAY_MS) : undefined} testID={testID}>
      <Text style={styles.head}>{title}</Text>
      <TextInput
        ref={input}
        value={value}
        onChangeText={setValue}
        placeholder={placeholder}
        placeholderTextColor={CRAYON.inkSub}
        style={styles.input}
        autoFocus={!IS_ANDROID}
        returnKeyType="done"
        onSubmitEditing={() => { void save(); }}
        maxLength={maxLength}
        testID={inputTestID}
      />
      {failed && <Text style={styles.error}>{t('couple.err_unknown')}</Text>}
      <CrayonButton
        label={t('common.save')}
        onPress={() => { void save(); }}
        disabled={!trimmed}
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
