/**
 * coupleTheme — 2.0 «크레용 다이어리» 색·글꼴(계획서 docs/plans/2026-12-20-couple-pivot.md «구현용 디자인 체계»).
 *
 * 지금은 커플 연결 화면(단계 C)만 쓴다. 단계 D 에서 앱 전체 색(src/constants/colors.ts)을 이 값으로 바꿀 때
 * 이 파일이 기준이 된다. 다크 모드 색은 아직 정하지 않았다 — 커플 화면은 종이(밝은) 바탕 고정.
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
} as const;

/** 손글씨 제목·큰 숫자 글꼴(Gaegu Bold) — 본문은 기존 브랜드 글꼴(나눔스퀘어라운드)이 자동으로 입혀진다 */
export const CRAYON_DISPLAY_FONT = BRAND_FONT.display;
