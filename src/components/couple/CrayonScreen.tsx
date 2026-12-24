/**
 * CrayonScreen — 뒤로 가기와 제목이 있는 크레용 화면 틀(설정 화면 공용, 12-21).
 * 화면마다 머리줄 높이·글자·바탕색이 제각각이던 것을 하나로 모은다.
 *   - 종이 바탕 · 제목은 손글씨 글꼴 가운데 · 왼쪽 ‹(누르는 면 44)
 *   - 내용은 최대 480 폭 가운데(태블릿·웹에서 줄이 화면 끝까지 늘어나지 않게)
 *   - 입력칸이 있는 화면도 쓰므로 키보드만큼 밀어 올린다
 */
import { type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { useAndroidKeyboardInset } from '@/hooks/useAndroidKeyboardInset';

/** 뒤로 — 웹에서 주소로 바로 들어와 돌아갈 곳이 없으면 마이로 간다 */
function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/(tabs)/my');
}

export interface CrayonScreenProps {
  title: string;
  children: ReactNode;
  /** 뒤로 — 없으면 앞 화면(돌아갈 곳이 없으면 마이) */
  onBack?: (() => void) | undefined;
  /** false = 내용이 스스로 스크롤한다(긴 목록) — 폭·여백도 내용이 정한다 */
  scroll?: boolean | undefined;
  testID?: string | undefined;
}

export function CrayonScreen({ title, children, onBack = goBack, scroll = true, testID }: CrayonScreenProps) {
  const { t } = useTranslation();
  const keyboard = useAndroidKeyboardInset(false);
  return (
    <SafeAreaView style={styles.screen} testID={testID}>
      <View style={styles.header}>
        <Pressable onPress={onBack} style={styles.back} accessibilityRole="button" accessibilityLabel={t('common.back')} testID="crayon-screen-back">
          <Ionicons name="chevron-back" size={24} color={CRAYON.ink} />
        </Pressable>
        <Text style={styles.title} accessibilityRole="header" numberOfLines={1}>{title}</Text>
        {/* 제목이 가운데 오도록 왼쪽과 같은 폭을 비운다 */}
        <View style={styles.back} />
      </View>
      <KeyboardAvoidingView style={[styles.flex, { paddingBottom: keyboard }]} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        {scroll ? (
          <ScrollView contentContainerStyle={styles.column} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {children}
          </ScrollView>
        ) : children}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CRAYON.paper },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 8, paddingVertical: 6 },
  back: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { flex: 1, textAlign: 'center', fontFamily: CRAYON_DISPLAY_FONT, fontSize: 24, color: CRAYON.ink },
  column: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 32, gap: 14 },
});
