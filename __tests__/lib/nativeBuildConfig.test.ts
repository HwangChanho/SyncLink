/** 빠져도 개발 앱에서는 멀쩡해 보이고 스토어 빌드에서만 깨지는 설정(12-21 릴리스 앱을 켜 보고 찾음) */
import { existsSync, readFileSync } from 'fs';

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

it('R8 이 «앱이 꺼져 있을 때 깨어나는» 부품을 지우지 않게 한다 — 지우면 그림 위젯·위치 보내기가 멈추고 켜는 순간 꺼진다', () => {
  const { expo } = read('app.json');
  const [, { android }] = expo.plugins.find((p: unknown) => Array.isArray(p) && p[0] === 'expo-build-properties');
  ['expo.modules.notifications.**', 'expo.modules.taskManager.**', 'expo.modules.adapters.react.apploader.**'].forEach((name) =>
    expect(android.extraProguardRules).toContain(`-keep class ${name} { *; }`));
});

it('expo-location 패치는 소스로 빌드해야 먹고, 잠긴 판과 맞아야 붙는다', () => {
  expect(read('package.json').expo.autolinking.android.buildFromSource).toContain('expo-location');
  const { version } = read('package-lock.json').packages['node_modules/expo-location'];
  expect(existsSync(`patches/expo-location+${version}.patch`)).toBe(true);
});
