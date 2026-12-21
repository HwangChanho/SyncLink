/**
 * useAndroidKeyboardInset — 자판이 화면 아래를 덮은 높이(Android 전용 · iOS 와 웹은 늘 0).
 *
 * 왜 필요한가: 앱이 상태 줄·내비게이션 바 밑까지 그리므로(edge-to-edge) Android 가 자판만큼 화면을 줄여 주지 않는다.
 * KeyboardAvoidingView 의 padding 은 올라올 때는 맞지만, 내려간 뒤에도 여백이 남아 시트가 바닥에서 떠 있다
 * (RN 0.81 — 닫힘 이벤트의 screenY 가 내비게이션 바를 뺀 값). 그래서 닫히면 그대로 0 으로 돌린다.
 *
 * @param includeNavBar 자리가 화면 맨 아래까지 닿으면 true(시트·탭 화면), SafeAreaView 가 아래 여백을 이미 뺐으면 false
 * @returns 아래에 줄 여백(pt). 자판이 없으면 0
 */
import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

export function useAndroidKeyboardInset(includeNavBar: boolean): number {
  const { bottom } = useSafeAreaInsets();
  const [height, setHeight] = useState(0);

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    // endCoordinates.height 는 내비게이션 바를 뺀 자판 높이다
    const show = Keyboard.addListener('keyboardDidShow', (e) => setHeight(e.endCoordinates.height));
    const hide = Keyboard.addListener('keyboardDidHide', () => setHeight(0));
    return () => { show.remove(); hide.remove(); };
  }, []);

  return height > 0 && includeNavBar ? height + bottom : height;
}
