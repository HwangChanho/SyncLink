/**
 * App entry point. Wraps the Expo Router entry so we can also register the
 * Android widget headless task before the JS runtime hands control to the
 * router.
 *
 * react-native-android-widget calls `registerWidgetTaskHandler(handler)`
 * once at module load; the OS then invokes `handler` whenever a widget on
 * the home screen needs a render. This must be registered eagerly (i.e.
 * before any Router code) because the headless task can fire even when the
 * full app isn't running.
 *
 * Web bundle: the package's NativeModules access throws on unsupported
 * platforms, so we skip the registration entirely on web. The router still
 * loads as the fallthrough import below.
 *
 * Sprint 19 TASK-1900.
 */

import { Platform } from 'react-native';

if (Platform.OS === 'android') {
  // Lazy require so the package isn't even pulled into the iOS / web bundle
  // graphs; metro tree-shakes the unused branch out at build time.
  const { registerWidgetTaskHandler } = require('react-native-android-widget');
  const { widgetTaskHandler } = require('./src/widgets/widgetTaskHandler');
  // Idempotent — package guards against double-registration internally.
  registerWidgetTaskHandler(widgetTaskHandler);
}

if (Platform.OS === 'ios') {
  // 상대가 그리기 시작하면 iOS 가 앱을 화면 없이 깨워 실시간 현황의 토큰을 준다
  require('./src/lib/liveDrawingDevice').watchLiveDrawingTokens();
}

if (Platform.OS !== 'web') {
  // 상대가 그림을 보내면 앱이 꺼져 있어도 깨어나 위젯을 새로 그린다 — 화면보다 먼저 등록해야 한다
  require('./src/lib/drawingPushTask').registerDrawingPushTask();
  // 위치 공유를 켠 휴대폰은 앱이 꺼져 있어도 움직일 때 깨어난다
  require('./src/lib/locationShare').defineLocationTask();
}

// Hand off to expo-router so the rest of the app boots normally. Must come
// after the widget handler registration so headless task firings during
// boot still resolve to a valid handler.
import 'expo-router/entry';
