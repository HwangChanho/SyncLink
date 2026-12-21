/**
 * withAndroidPaperTheme — OS 가 그리는 확인 창(showAlert)의 색을 앱과 맞춘다(Android).
 *
 * 앱이 따로 정하지 않으면 AppCompat 기본값(흰 창 · 청록 단추)이 나온다 — 앱 안에 청록은 없다.
 * colorAccent 는 확인 창 단추와 글자 커서·선택 손잡이에, colorBackgroundFloating 은 확인 창 바탕에 쓰인다.
 */
const { withAndroidStyles, AndroidConfig } = require('@expo/config-plugins');

/** 값은 src/constants/coupleTheme.ts 의 CRAYON.coral · CRAYON.paper 와 같다 */
const ITEMS = { colorAccent: '#EE8577', colorBackgroundFloating: '#FBF4E8' };

module.exports = (config) =>
  withAndroidStyles(config, (cfg) => {
    for (const [name, value] of Object.entries(ITEMS)) {
      cfg.modResults = AndroidConfig.Styles.assignStylesValue(cfg.modResults, {
        add: true,
        parent: AndroidConfig.Styles.getAppThemeGroup(),
        name,
        value,
      });
    }
    return cfg;
  });
