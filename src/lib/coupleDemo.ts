/**
 * coupleDemo — 둘러보기(로그인 안 함) 예시 커플 화면의 견본 값(2.0, LEAD 12-21 «예시 커플 화면»).
 *
 * 숫자·날짜만 여기서 만든다(이름·글은 언어별 문구 키). 시안 mock-crayon 과 같게 «312일째»가 늘 보이도록
 * 사귄 날을 «오늘 - 311일»로 잡는다 → 다음 기념일·사진 날짜도 오늘 기준으로 자연스럽게 따라온다.
 */
import { formatLocalDate } from './coupleDays';
import type { CoupleQuestionState } from './coupleQuestionDay';

/** 예시 함께한 날(시안 숫자) */
export const DEMO_DAY_COUNT = 312;
/** 예시 질문 번호(시안 «#12») */
export const DEMO_QUESTION_ID = 12;

/** n일 전 'YYYY-MM-DD' */
function daysAgo(now: Date, n: number): string {
  return formatLocalDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - n));
}

/**
 * 예시 사귄 날 — 오늘이 늘 DEMO_DAY_COUNT 번째 날이 되게.
 * @param now - 지금(시험용 주입)
 * @returns 'YYYY-MM-DD'
 */
export function demoStartedOn(now: Date = new Date()): string {
  return daysAgo(now, DEMO_DAY_COUNT - 1);
}

/**
 * 예시 사진 날짜들(최신순) — 홈 두 장·사진 탭 격자에 쓴다.
 * @param now   - 지금(시험용 주입)
 * @param count - 장수
 * @returns 'YYYY-MM-DD' 배열. 이틀에 한 장꼴, 같은 날 두 장도 섞인다(날짜 표시가 첫 장에만 붙는 모습)
 */
export function demoPhotoDates(now: Date = new Date(), count = 6): string[] {
  const gaps = [3, 3, 9, 16, 16, 24, 31, 40, 52];
  return gaps.slice(0, count).map((g) => daysAgo(now, g));
}

/** 예시 질문 상태 — 내가 답했고 상대 차례(봉투 잠김 · 콕 버튼 보임 → 누르면 로그인 안내) */
export const DEMO_QUESTION_STATE: CoupleQuestionState = {
  currentQuestionId: DEMO_QUESTION_ID,
  meAnswered: true,
  partnerAnswered: false,
  lastDoneQuestionId: DEMO_QUESTION_ID - 1,
  lastDoneAt: null,
  doneCount: DEMO_QUESTION_ID - 1,
  nudgeBlock: null,
};

/** 예시 위치 — 서울 안 3km 남짓(예시 홈의 위치 카드 · 위치 공유 안내 그림) */
export const DEMO_LOCATION = {
  mine: { point: { lat: 37.558, lng: 126.92, at: 0 } },
  partner: { point: { lat: 37.54, lng: 126.948, at: 0 } },
  now: 0,
};
