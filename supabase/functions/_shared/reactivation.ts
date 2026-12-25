/**
 * 재방문 알림(reactivation-push)을 누구에게 어떤 글로 보낼지 정하는 순수 함수.
 * 서버(Deno)와 시험(jest)이 같이 쓴다 — 여기서 DB·네트워크를 부르지 않는다.
 */

const DAY_MS = 24 * 3600 * 1000;
/** 상대가 있는 회원: 이만큼 아무것도 안 하면 */
export const INACTIVE_DAYS = 7;
/** 상대가 없는 회원: 가입하고 이만큼 지나면. 초대 링크가 7일이라 살아 있는 동안 한 번 알린다 */
export const ALONE_DAYS = 1;
/**
 * 상대가 없는 회원에게는 가입하고 이 안에만 알린다.
 * 🔴 purge-ended-couples 의 KEEP_DAYS(90)보다 크면 안 된다 — 끊은 지 90일이 지나면 헤어진 기록이 지워져
 *    «처음부터 혼자»와 구별되지 않는다. 기록이 지워진 회원은 가입한 지도 90일이 넘었으므로 이 값이 걸러 준다.
 */
export const ALONE_UNTIL_DAYS = 90;

/** 회원이 속한 커플 공간 하나 */
export interface CoupleSpace {
  /** 이 공간의 사람 수(1 = 부르고 기다리는 중) */
  members: number;
  /** 끊은 사이인가 */
  ended: boolean;
}

/** together = 상대가 있다 · alone = 상대를 아직 못 만났다 */
export type ReactivationKind = 'together' | 'alone';

/**
 * 한 회원에게 보낼 알림의 종류.
 * @param spaces    - 이 회원의 커플 공간들
 * @param createdAt - 가입한 때(ISO)
 * @param active    - 최근 INACTIVE_DAYS 안에 일정·답·사진·그림을 올렸나
 * @param now       - 지금(ms)
 * @returns 보내지 않으면 null. 헤어진 뒤 새 상대가 없는 회원에게는 부르라는 말도, 둘이 답하라는 말도 보내지 않는다
 */
export function reactivationKind(
  spaces: readonly CoupleSpace[], createdAt: string, active: boolean, now: number,
): ReactivationKind | null {
  const joinedDays = (now - Date.parse(createdAt)) / DAY_MS;
  if (spaces.some((s) => !s.ended && s.members > 1)) {
    return !active && joinedDays >= INACTIVE_DAYS ? 'together' : null;
  }
  if (spaces.some((s) => s.ended)) return null;
  // 혼자 일정을 넣었어도 상대는 아직 없다 → 활동은 보지 않는다
  return joinedDays >= ALONE_DAYS && joinedDays < ALONE_UNTIL_DAYS ? 'alone' : null;
}

/** 종류·언어별 문구 */
const MESSAGE = {
  together: {
    ko: { title: '오늘의 질문이 도착했어요', body: '둘 다 답하면 편지가 열려요.' },
    en: { title: "Today's question is here", body: 'The letter opens when you both answer.' },
    ja: { title: '今日の質問が届きました', body: 'ふたりが答えると手紙が開きます。' },
    zh: { title: '今天的问题来了', body: '两个人都回答，信就会打开。' },
  },
  alone: {
    ko: { title: '상대를 불러 보세요', body: '둘이 함께 답하면 편지가 열려요.' },
    en: { title: 'Invite your partner', body: "Answer today's question together to open the letter." },
    ja: { title: '相手を呼んでみましょう', body: 'ふたりで答えると手紙が開きます。' },
    zh: { title: '邀请另一半吧', body: '两个人一起回答，信就会打开。' },
  },
} as const;

/** @param locale - users.locale. 모르면 한국어 */
export function reactivationMessage(kind: ReactivationKind, locale: string | null): { title: string; body: string } {
  const byLocale: Record<string, { title: string; body: string }> = MESSAGE[kind];
  return byLocale[locale ?? 'ko'] ?? MESSAGE[kind].ko;
}
