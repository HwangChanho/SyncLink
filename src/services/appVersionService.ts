/**
 * appVersionService — 이 앱이 «지금도 써도 되는 버전»인지 확인한다(강제 업데이트).
 *
 * 최소 버전은 웹에 올린 `public/app-version.json` 한 곳에 있다. 올리려면 숫자를 바꾸고 웹을 배포한다.
 * 🔴 두 스토어에서 **실제로 받을 수 있는 버전보다 높이면** 모든 사용자가 갇힌다.
 */
import { Platform } from 'react-native';
import * as Application from 'expo-application';

const MIN_VERSION_URL = 'https://synclink.pages.dev/app-version.json';
/** «2.1.0» 꼴만 믿는다 — 웹이 다른 내용(없는 쪽의 HTML 등)을 주면 막지 않는다 */
const VERSION = /^\d+(\.\d+)*$/;

/**
 * 버전 a 가 b 보다 낮은가(«2.9.0» < «2.10.0»). 둘 중 하나라도 버전 꼴이 아니면 false.
 */
export function isOlder(a: unknown, b: unknown): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || !VERSION.test(a) || !VERSION.test(b)) return false;
  const [x, y] = [a.split('.').map(Number), b.split('.').map(Number)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const diff = (x[i] ?? 0) - (y[i] ?? 0);
    if (diff !== 0) return diff < 0;
  }
  return false;
}

/**
 * 스토어에서 새로 받아야만 계속 쓸 수 있는가.
 * 웹이거나 인터넷·서버 문제로 확인하지 못하면 false — 확인 실패로 앱을 막지 않는다.
 */
export async function mustUpdateApp(): Promise<boolean> {
  if (Platform.OS === 'web') return false;
  try {
    const response = await fetch(MIN_VERSION_URL, { cache: 'no-store' });
    if (!response.ok) return false;
    const minimum = (await response.json()) as Record<string, unknown> | null;
    return isOlder(Application.nativeApplicationVersion, minimum?.[Platform.OS]);
  } catch {
    return false;
  }
}
