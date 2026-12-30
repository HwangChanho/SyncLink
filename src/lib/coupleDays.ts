/**
 * coupleDays — 커플 «함께한 날» 계산(2.0).
 *
 * 🔑 세는 법(LEAD 12-20 결정): **사귄 날 = 1일**(한국 관례 — 100일 = 사귄 날 + 99일).
 *   기존 D-day 계산(relativeDate.dDayFromToday)은 사귄 날 당일이 0 이라, 그 값에 1 을 더한다.
 * 모든 계산은 기기 지역 시간의 «달력 날짜» 기준이다(앱의 다른 날짜 계산과 같다).
 */
import { dDayFromToday } from './relativeDate';
import { toDateKey } from './calendarRange';

/** YYYY-MM-DD 형식(사귄 날 저장 형식 = Postgres date) */
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * 'YYYY-MM-DD' 를 기기 지역 시간 자정의 Date 로 바꾼다.
 * 🔴 `new Date('2026-02-11')` 은 UTC 자정으로 읽혀 서쪽 시간대에서 하루 앞당겨진다 — 그래서 직접 쪼갠다.
 *
 * @param value - 'YYYY-MM-DD'
 * @returns 지역 자정 Date. 형식이 틀리거나 없는 날짜(2월 30일 등)면 null
 */
export function parseLocalDate(value: string): Date | null {
  const m = ISO_DATE.exec(value);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]) - 1;
  const d = Number(m[3]);
  const date = new Date(y, mo, d);
  // 2월 30일 같은 값은 Date 가 다음 달로 넘겨 버린다 → 되읽어 같은지 본다
  if (date.getFullYear() !== y || date.getMonth() !== mo || date.getDate() !== d) return null;
  return date;
}

/**
 * Date → 'YYYY-MM-DD'(지역 날짜). 사귄 날을 서버에 보낼 때 쓴다.
 * @param date - 날짜
 * @returns 'YYYY-MM-DD'
 */
export function formatLocalDate(date: Date): string {
  return toDateKey(date);
}

/**
 * 일정이 며칠에 걸치나. 하루 = 1.
 * 자정을 조금 넘기는 밤 약속(12시간 미만)은 하루로 센다 — 23:30~00:30 이 «이틀짜리 줄»로 보이지 않게.
 * @param startAt - 시작
 * @param endAt   - 끝(자정 정각이면 전날까지)
 */
export function coveredDays(startAt: Date, endAt: Date): number {
  if (endAt.getTime() - startAt.getTime() < 12 * 60 * 60 * 1000) return 1;
  const last = new Date(endAt.getTime() - 1);
  // 자정끼리 뺀 값 — 서머타임으로 하루가 23·25시간이어도 반올림으로 맞는다
  const first0 = new Date(startAt.getFullYear(), startAt.getMonth(), startAt.getDate()).getTime();
  const last0 = new Date(last.getFullYear(), last.getMonth(), last.getDate()).getTime();
  return Math.round((last0 - first0) / (24 * 60 * 60 * 1000)) + 1;
}

/**
 * 함께한 날 — 사귄 날 당일이 1일.
 *
 * @param startedOn - 사귄 날 'YYYY-MM-DD'
 * @param now       - 오늘(시험용으로 주입). 기본 = 지금
 * @returns 1 이상의 일수. 사귄 날이 미래이거나 형식이 틀리면 null(화면은 숫자 대신 안내를 보인다)
 */
export function daysTogether(startedOn: string, now: Date = new Date()): number | null {
  const start = parseLocalDate(startedOn);
  if (!start) return null;
  // dDayFromToday(과거) 는 음수 — 부호를 바꾸면 «지난 날 수», 여기에 당일 1일을 더한다
  const elapsed = -dDayFromToday(start, now);
  if (elapsed < 0) return null;
  return elapsed + 1;
}

/**
 * 'YYYY-MM-DD' → 화면에 보일 날짜. 한국어 '2026. 2. 11.' · 영어 'Feb 11, 2026' · 일본어·중국어 '2026/2/11'
 * @param value  - 'YYYY-MM-DD'
 * @param locale - 화면 언어. 영어만 달을 글자로 쓴다(숫자만이면 나라마다 월·일 순서가 달라 헷갈린다)
 * @returns 그 언어의 날짜 표기. 형식이 틀리면 받은 글자 그대로
 */
export function formatDay(value: string, locale: string): string {
  const d = parseLocalDate(value);
  if (!d) return value;
  const month = locale.startsWith('en') ? 'short' : 'numeric';
  return new Intl.DateTimeFormat(locale, { year: 'numeric', month, day: 'numeric' }).format(d);
}
