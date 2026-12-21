/**
 * withAndroidWidgetNames — 위젯 고르기 화면의 이름을 휴대폰 언어로(Android).
 *
 * react-native-android-widget 은 label 을 매니페스트에 그대로 적는다 → app.json 에는 "@string/widget_…_label" 을 적고
 * 기본 글(한국어)은 여기서, 언어별 글은 expo.locales 의 android 묶음(locales/*.json)에서 넣는다.
 * 설명은 위젯 플러그인이 widget_<이름>_description 으로 기본 글을 만들어 주므로 locales 만 있으면 된다.
 *
 * 🔴 언어 폴더(values-b+en 등)가 생기면 lint 가 «모든 글이 번역됐나»를 본다. Expo 가 넣는 expo_runtime_version 처럼
 *    번역할 것이 아닌 글까지 걸려 스토어 빌드(lintVital)가 멈추므로 그 검사만 끈다.
 */
const { withStringsXml, withAppBuildGradle, AndroidConfig } = require('@expo/config-plugins');
const ko = require('../locales/ko.json').android;

module.exports = (config) => {
  const named = withStringsXml(config, (cfg) => {
    cfg.modResults = AndroidConfig.Strings.setStringItem(
      Object.entries(ko).filter(([name]) => name.endsWith('_label')).map(([name, text]) => ({ _: text, $: { name } })),
      cfg.modResults,
    );
    return cfg;
  });
  return withAppBuildGradle(named, (cfg) => {
    if (cfg.modResults.contents.includes("disable 'MissingTranslation'")) return cfg;
    const anchor = 'android {\n';
    if (!cfg.modResults.contents.includes(anchor)) throw new Error('withAndroidWidgetNames: build.gradle 의 android 블록을 찾지 못했다');
    cfg.modResults.contents = cfg.modResults.contents.replace(anchor, `${anchor}    lint { disable 'MissingTranslation' }\n`);
    return cfg;
  });
};
