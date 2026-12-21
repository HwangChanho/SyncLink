/**
 * coupleTheme — 2.0 «크레용 다이어리» 색·글꼴. 앱 전체가 이 색 하나를 쓴다(다크 모드·강조색 고르기 없음, LEAD 12-21).
 */
import { BRAND_FONT } from './fonts';

export const CRAYON = {
  /** 크림 종이 바탕 */
  paper: '#FBF4E8',
  /** 카드 안쪽 */
  card: '#FFFDF8',
  /** 잉크(글자·외곽선) */
  ink: '#3E3631',
  /** 잉크 보조(작은 글·안내) */
  inkSub: '#8A7F76',
  /** 코랄 — 주 버튼·하트·내 자리 점선 */
  coral: '#EE8577',
  /** 버터 — 강조 형광펜·내 자리 */
  butter: '#F6D36B',
  /** 하늘 — 상대 자리 */
  sky: '#93C1E0',
  /** 봉투 몸통·덮개 */
  envelope: '#FFF6E3',
  envelopeFlap: '#F4DDB4',
  /** 위험(끊기 등) */
  danger: '#D9534F',
  /** 코랄 위 글자 */
  onCoral: '#FFFFFF',
  /** 형광펜(숫자 밑줄 강조) */
  highlight: '#F9DC86',
  /** 가는 구분선(시안 --divider) */
  divider: '#D9CDBE',
} as const;

/** 손글씨 제목·큰 숫자 글꼴(Gaegu Bold) — 본문은 기존 브랜드 글꼴(나눔스퀘어라운드)이 자동으로 입혀진다 */
export const CRAYON_DISPLAY_FONT = BRAND_FONT.display;

/** 공용 부품(useColors)이 읽는 색 이름표 */
export interface ThemePalette {
  primary: string;
  primaryLight: string;
  primaryDark: string;
  accent: string;
  background: string;
  backgroundAlt: string;
  surface: string;
  surfaceAlt: string;
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  textInverse: string;
  textPlaceholder: string;
  border: string;
  borderStrong: string;
  success: string;
  warning: string;
  error: string;
  tabActive: string;
  tabInactive: string;
  inputBackground: string;
  inputBorder: string;
  inputFocus: string;
}

/** 크레용 색표 — 위 이름표에 크레용 색을 채운 것 */
export const CRAYON_PALETTE: ThemePalette = {
  primary: CRAYON.coral,
  primaryLight: '#FBE3DE',
  primaryDark: '#D96C5E',
  accent: CRAYON.coral,
  background: CRAYON.paper,
  backgroundAlt: CRAYON.envelope,
  surface: CRAYON.card,
  surfaceAlt: CRAYON.paper,
  textPrimary: CRAYON.ink,
  textSecondary: CRAYON.inkSub,
  textTertiary: CRAYON.inkSub,
  textInverse: CRAYON.onCoral,
  textPlaceholder: CRAYON.inkSub,
  border: CRAYON.divider,
  borderStrong: CRAYON.ink,
  success: '#358D53',
  warning: '#B08227',
  error: CRAYON.danger,
  tabActive: CRAYON.ink,
  tabInactive: CRAYON.inkSub,
  inputBackground: CRAYON.card,
  inputBorder: CRAYON.divider,
  inputFocus: CRAYON.coral,
};

/** 줄(CrayonRow)이 든 카드의 안쪽 여백 — 마이·설정 화면 공용 */
export const SETTINGS_CARD = { paddingHorizontal: 16, paddingVertical: 2 } as const;
