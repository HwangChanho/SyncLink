/**
 * 브랜드 글꼴 — 2.0 크레용 다이어리(제목 손글씨) + 1.5.0 본문.
 *
 *   제목·큰 숫자 = 개구(Gaegu Bold) 손글씨. 1.5.0 의 주아(Jua)는 2.0 에서 앱에서 뺐다
 *     (글꼴 파일은 스토어 그림 도구 scripts/store-screenshots 가 아직 써서 assets/fonts 에 남아 있다).
 *   본문 = 나눔스퀘어라운드 R/B/EB — 둥글지만 작은 글씨도 잘 읽힌다.
 *   오늘의 질문 일본어·중국어 = Yomogi · ZCOOL KuaiLe 에서 질문 글자만 뽑은 것(scripts/build-question-fonts.mjs).
 *   (모두 SIL OFL 1.1 — 고지는 assets/fonts/ 와 설정 > 오픈소스 라이선스)
 *
 * 🔑 적용 방식: 화면들이 RN `Text` 를 직접 쓰던 구조라, 공용 `Text`/`TextInput`
 *   (src/components/common/AppText.tsx)이 스타일의 **크기·굵기를 보고 글꼴을 고른다.**
 *   화면 코드는 fontFamily 를 몰라도 된다. 직접 fontFamily 를 지정한 곳은 그대로 존중한다.
 *
 * 🔴 커스텀 글꼴은 굵기를 파일로 고른다. fontWeight 를 그대로 두면 Android 는 가짜 굵게를
 *   덧씌우거나 시스템 글꼴로 되돌아가고, iOS 는 같은 패밀리에서 굵기를 다시 찾다 실패할 수 있다.
 *   그래서 글꼴을 정하면 fontWeight 는 'normal' 로 되돌린다(resolveBrandFont 참고).
 */
import type { TextStyle } from 'react-native';
import { QUESTION_GLYPHS_JA, QUESTION_GLYPHS_ZH } from './questionGlyphs';

/** useFonts 에 등록하는 별칭 이름. 파일명 대신 별칭을 써야 플랫폼마다 이름이 같다. */
export const BRAND_FONT = {
  body:          'UriharuBody',         // 나눔스퀘어라운드 Regular
  bodyBold:      'UriharuBodyBold',     // 나눔스퀘어라운드 Bold
  bodyExtraBold: 'UriharuBodyExtraBold', // 나눔스퀘어라운드 ExtraBold
  display:       'UriharuDisplay',     // 개구 Bold(손글씨)
  questionJa:    'UriharuQuestionJa',  // Yomogi — 오늘의 질문 일본어 본문만
  questionZh:    'UriharuQuestionZh',  // ZCOOL KuaiLe — 오늘의 질문 중국어 본문만
} as const;

/** useFonts 에 그대로 넘기는 맵(별칭 → 번들 에셋). */
export const BRAND_FONT_ASSETS = {
  [BRAND_FONT.body]:          require('../../assets/fonts/NanumSquareRoundR.ttf'),
  [BRAND_FONT.bodyBold]:      require('../../assets/fonts/NanumSquareRoundB.ttf'),
  [BRAND_FONT.bodyExtraBold]: require('../../assets/fonts/NanumSquareRoundEB.ttf'),
  [BRAND_FONT.display]:       require('../../assets/fonts/Gaegu-Bold.ttf'),
  [BRAND_FONT.questionJa]:    require('../../assets/fonts/QuestionJa.ttf'),
  [BRAND_FONT.questionZh]:    require('../../assets/fonts/QuestionZh.ttf'),
};

/**
 * 오늘의 질문 본문 글꼴 — 언어마다 손글씨가 다르다(개구에는 가나·한자가 없다).
 * 일·중 글꼴은 질문에 쓰인 글자만 들어 있어, 없는 글자가 하나라도 있으면(앱보다 나중에 더한 질문)
 * 한 문장에 글꼴이 섞이지 않게 통째로 본문 글꼴을 쓴다.
 *
 * @param locale - 본문이 쓰인 언어('ko' | 'en' | 'ja' | 'zh', 'ja-JP' 꼴도 된다)
 * @param text   - 질문 본문
 * @returns 글꼴 별칭. undefined 면 본문 글꼴에 맡긴다
 */
export function questionFontFor(locale: string, text: string): string | undefined {
  const hasAll = (glyphs: string) => [...text].every((ch) => glyphs.includes(ch));
  if (locale.startsWith('ja')) return hasAll(QUESTION_GLYPHS_JA) ? BRAND_FONT.questionJa : undefined;
  if (locale.startsWith('zh')) return hasAll(QUESTION_GLYPHS_ZH) ? BRAND_FONT.questionZh : undefined;
  return BRAND_FONT.display;
}

/** 제목 글꼴을 쓰는 최소 크기. textStyles.h3(20) 이상이 제목이다. */
const TITLE_MIN_SIZE = 20;
/** 제목 글꼴을 쓰는 최소 굵기. h3 가 semibold(600)라 600 부터. */
const TITLE_MIN_WEIGHT = 600;

/**
 * fontWeight 값을 숫자로 바꾼다('bold' → 700, 'normal'/없음 → 400).
 * @param w - RN fontWeight
 * @returns 100~900
 */
function weightNumber(w: TextStyle['fontWeight']): number {
  if (w === undefined || w === 'normal') return 400;
  if (w === 'bold') return 700;
  const n = typeof w === 'number' ? w : Number(w);
  // 'ultralight' 같은 이름 굵기는 RN 에서 드물다 — 모르면 보통 굵기로 본다
  return Number.isFinite(n) ? n : 400;
}

/**
 * 평탄화된 스타일을 보고 브랜드 글꼴을 고른다.
 *
 * @param style - StyleSheet.flatten 결과(없으면 빈 객체)
 * @returns 덧씌울 스타일. 이미 fontFamily 가 있으면 null(존중 — 아이콘·고정폭 글꼴 등)
 *
 * 규칙:
 *   - 크기 ≥ 20 && 굵기 ≥ 600 → 손글씨(제목)
 *   - 굵기 ≥ 800 → 나눔R ExtraBold / ≥ 600 → Bold / 그 외 → Regular
 *   - 나눔에는 Medium(500)이 없어 Regular 로 간다(Bold 로 올리면 라벨이 전부 무거워진다)
 */
export function resolveBrandFont(
  style: TextStyle | undefined,
): Pick<TextStyle, 'fontFamily' | 'fontWeight'> | null {
  const s = style ?? {};
  if (s.fontFamily) return null;

  const size = typeof s.fontSize === 'number' ? s.fontSize : 14;
  const weight = weightNumber(s.fontWeight);

  let fontFamily: string;
  if (size >= TITLE_MIN_SIZE && weight >= TITLE_MIN_WEIGHT) fontFamily = BRAND_FONT.display;
  else if (weight >= 800) fontFamily = BRAND_FONT.bodyExtraBold;
  else if (weight >= 600) fontFamily = BRAND_FONT.bodyBold;
  else fontFamily = BRAND_FONT.body;

  return { fontFamily, fontWeight: 'normal' };
}
