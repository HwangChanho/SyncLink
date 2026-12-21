/** 앱 밖에서 보이는 글(iOS 권한 창·위젯 고르기 화면) — 언어 파일이 하나라도 빠지면 그 언어 사용자에게 다른 말이 나온다 */
import { readFileSync } from 'fs';

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const { expo } = read('app.json');
const files = expo.locales as Record<string, string>;

it('네 언어가 모두 있고, 열쇠가 같다', () => {
  expect(Object.keys(files).sort()).toEqual(['en', 'ja', 'ko', 'zh-Hans']);
  const keys = Object.values(files).map((f) => Object.keys(read(f).ios).sort());
  keys.forEach((k) => expect(k).toEqual(keys[0]));
});

it('한국어 파일이 app.json 의 문구와 같다(고칠 때 한쪽만 고치지 않게)', () => {
  const ko = read(files.ko!).ios as Record<string, string>;
  const info = expo.ios.infoPlist as Record<string, unknown>;
  const [, location] = expo.plugins.find((p: unknown) => Array.isArray(p) && p[0] === 'expo-location');
  const base: Record<string, unknown> = {
    ...info,
    NSLocationWhenInUseUsageDescription: location.locationWhenInUsePermission,
    NSLocationAlwaysAndWhenInUseUsageDescription: location.locationAlwaysAndWhenInUsePermission,
    NSLocationAlwaysUsageDescription: location.locationAlwaysPermission,
  };
  Object.entries(ko).forEach(([key, text]) => expect([key, base[key]]).toEqual([key, text]));
  // app.json 에 있는 권한 문구가 언어 파일에 빠지지 않았나
  expect(Object.keys(base).filter((k) => k.endsWith('UsageDescription')).sort()).toEqual(Object.keys(ko).sort());
});

it('위젯 고르기 화면의 이름·설명이 네 언어에 모두 있다', () => {
  const swift = ['SyncLinkWidget', 'DrawingWidget'].map((f) => readFileSync(`targets/widget/${f}.swift`, 'utf8')).join('\n');
  const used = [...swift.matchAll(/\.(?:configurationDisplayName|description)\("([^"]+)"\)/g)].map((m) => m[1]);
  expect(used).toHaveLength(10);
  Object.keys(files).forEach((code) => {
    const text = readFileSync(`targets/widget/${code}.lproj/Localizable.strings`, 'utf8');
    used.forEach((key) => expect(text).toContain(`"${key}" = "`));
  });
});

it('Android 위젯의 이름·설명이 네 언어에 모두 있고, 한국어 설명은 app.json 과 같다', () => {
  const [, { widgets }] = expo.plugins.find((p: unknown) => Array.isArray(p) && p[0] === 'react-native-android-widget');
  const ko = read(files.ko!).android as Record<string, string>;
  const names = (widgets as { name: string; label: string; description: string }[]).flatMap((w) => {
    const key = `widget_${w.name.toLowerCase()}`;
    expect(w.label).toBe(`@string/${key}_label`);
    expect(ko[`${key}_description`]).toBe(w.description);
    return [`${key}_label`, `${key}_description`];
  });
  Object.values(files).forEach((f) => expect(Object.keys(read(f).android).sort()).toEqual([...names].sort()));
});
