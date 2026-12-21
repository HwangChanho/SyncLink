/**
 * useSheetFocus — 아래 시트(CrayonSheet)가 열리면 글칸에 바로 커서와 자판을 준다.
 *
 * iOS·웹은 autoFocus 로 된다. Android 는 시트 창이 초점을 받기 전에 커서를 주면 커서만 깜빡이고 자판이 안 올라온다.
 * 초점을 받은 때를 알려 주는 이벤트가 없어, 시트가 다 올라올 만큼 기다렸다가 준다.
 *
 * 쓰는 법: `<CrayonSheet onShown={focus.onShown}>` + `<TextInput ref={focus.input} autoFocus={focus.autoFocus}>`
 */
import { useRef } from 'react';
import { Platform } from 'react-native';
import type { TextInput } from '@/components/common/AppText';

const IS_ANDROID = Platform.OS === 'android';
const ANDROID_FOCUS_DELAY_MS = 400;

export function useSheetFocus() {
  const input = useRef<TextInput>(null);
  return {
    input,
    autoFocus: !IS_ANDROID,
    onShown: IS_ANDROID ? () => { setTimeout(() => input.current?.focus(), ANDROID_FOCUS_DELAY_MS); } : undefined,
  };
}
