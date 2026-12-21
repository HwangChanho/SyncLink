/**
 * GoHome — 볼 것이 없는 화면을 닫고 홈으로 보낸다(상대가 없는데 그림 위젯을 눌렀을 때 등).
 * Redirect 는 탭 위에 탭을 하나 더 얹어, 홈에서 «뒤로»를 누르면 앱이 닫히지 않고 홈이 또 나온다 → 이미 있는 탭으로 돌아간다.
 */
import { useCallback } from 'react';
import { router, useFocusEffect } from 'expo-router';

export function GoHome() {
  useFocusEffect(useCallback(() => { router.dismissTo('/(tabs)'); }, []));
  return null;
}
