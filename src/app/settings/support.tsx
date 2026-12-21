/**
 * SupportScreen — 앱 안에서 버그를 제보하거나 문의를 넣는 화면.
 *
 * 종전에는 "개발자에게 문의" 가 `mailto:` 를 열었다. 웹에서 브라우저가 막으면
 * 아무 일도 일어나지 않았고(사용자는 보낸 줄 안다), 메일 앱이 없는 기기엔 경로가
 * 아예 없었다. 이제 여기서 받아 서버에 저장하고 관리자 메일로 알린다.
 *
 * 마이 → «문의하기» 에서 진입.
 */

import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text, TextInput } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonScreen } from '@/components/couple/CrayonScreen';
import { CRAYON } from '@/constants/coupleTheme';
import { showAlert } from '@/lib/webAlert';
import { useAuthStore } from '@/stores/authStore';
import { useSubscriptionStore } from '@/stores/subscriptionStore';
import {
  submitSupport,
  SUPPORT_MSG_MAX,
  SUPPORT_MSG_MIN,
  type SupportKind,
} from '@/services/supportService';

export default function SupportScreen() {
  const { t } = useTranslation();

  const user = useAuthStore((s) => s.user);
  const plan = useSubscriptionStore((s) => s.plan);

  const [kind, setKind] = useState<SupportKind>('bug');
  const [message, setMessage] = useState('');
  const [replyEmail, setReplyEmail] = useState('');
  const [sending, setSending] = useState(false);

  const trimmed = message.trim();
  const canSubmit = trimmed.length >= SUPPORT_MSG_MIN && !sending;

  const handleSubmit = async () => {
    if (!canSubmit) return;
    setSending(true);
    try {
      // 계정 정보는 서비스가 아니라 여기서 넘긴다 — 서비스는 스토어에 의존하지 않는다.
      await submitSupport(
        // exactOptionalPropertyTypes 라 undefined 를 넘길 수 없다 — 키를 통째로 뺀다.
        { kind, message: trimmed, ...(user ? {} : { replyEmail }) },
        { plan, pushEnabled: user?.push_enabled ? 'on' : 'off' },
      );

      // 🔴 RN 의 Alert 은 웹에서 완전한 no-op 다. 반드시 showAlert 을 쓸 것.
      // common.confirm 은 '최종 확인'(파괴적 동작 재확인용)이라 여기엔 맞지 않는다.
      showAlert(t('support.thanks_title'), t('support.thanks_body'), [
        { text: t('common.ok'), onPress: () => router.back() },
      ]);
      setMessage('');
      setReplyEmail('');
    } catch (e) {
      // 서비스가 i18n 키를 담아 던진다. 모르는 키면 일반 실패 문구로 떨어진다.
      const key = (e as Error).message;
      const msg = key.startsWith('support.') ? t(key) : t('support.error_failed');
      showAlert(t('support.error_title'), msg);
    } finally {
      setSending(false);
    }
  };

  const KINDS: { value: SupportKind; label: string }[] = [
    { value: 'bug', label: t('support.kind_bug') },
    { value: 'inquiry', label: t('support.kind_inquiry') },
  ];

  return (
    <CrayonScreen title={t('couple.my_support')}>
      {/* 종류 — 고른 쪽이 버터색 */}
      <View style={styles.kinds}>
        {KINDS.map(({ value, label }, i) => (
          <Pressable
            key={value}
            style={styles.kind}
            onPress={() => setKind(value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: kind === value }}
            testID={`support-kind-${value}`}
          >
            <CrayonBox seed={83 + i} radius={24} strokeWidth={2} fill={kind === value ? CRAYON.butter : CRAYON.card} style={styles.kindBox}>
              <Text style={styles.kindText}>{label}</Text>
            </CrayonBox>
          </Pressable>
        ))}
      </View>

      {/* 본문 — 입력칸 바탕은 상자가 그린다 */}
      <CrayonBox seed={89}>
        <TextInput
          style={styles.message}
          value={message}
          onChangeText={setMessage}
          placeholder={kind === 'bug' ? t('support.placeholder_bug') : t('support.placeholder_inquiry')}
          placeholderTextColor={CRAYON.inkSub}
          multiline
          textAlignVertical="top"
          maxLength={SUPPORT_MSG_MAX}
          editable={!sending}
          testID="support-message"
        />
      </CrayonBox>

      {/* 비로그인 사용자만 회신 주소를 묻는다 — 로그인 상태면 계정 메일을 쓴다. */}
      {!user && (
        <CrayonBox seed={97} radius={24}>
          <TextInput
            style={styles.email}
            value={replyEmail}
            onChangeText={setReplyEmail}
            placeholder={t('support.reply_email_label')}
            placeholderTextColor={CRAYON.inkSub}
            autoCapitalize="none"
            keyboardType="email-address"
            editable={!sending}
          />
        </CrayonBox>
      )}

      <CrayonButton label={t('support.submit')} onPress={() => { void handleSubmit(); }} disabled={!canSubmit} loading={sending} testID="support-submit" />
      <Text style={styles.note}>{t('support.diagnostics_note')}</Text>
    </CrayonScreen>
  );
}

const styles = StyleSheet.create({
  kinds: { flexDirection: 'row', gap: 10 },
  kind: { flex: 1 },
  kindBox: { height: 48, alignItems: 'center', justifyContent: 'center' },
  kindText: { fontSize: 15, color: CRAYON.ink, fontWeight: '700' },
  message: { minHeight: 170, padding: 16, fontSize: 16, lineHeight: 23, color: CRAYON.ink },
  email: { height: 48, paddingHorizontal: 18, fontSize: 16, color: CRAYON.ink },
  note: { fontSize: 12, lineHeight: 18, color: CRAYON.inkSub, textAlign: 'center' },
});
