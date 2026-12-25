/**
 * locationTerms — 위치 약관의 판과, 새 판이 시작되는 때.
 *
 * 새 판(제8조)은 «지도 그림을 외부 지도 서버에서 받는다»를 담는다. 약관 제4조가 시행 7일 전 안내를 약속하므로
 * 그날까지는 안내 줄(TermsNotice)과 낙서 지도를, 그날부터는 새 판과 진짜 지도(LiveMap)를 쓴다.
 * 🔴 2.2.0 공개가 2027-01-01 보다 늦어지면 NEXT_TERMS_AT 과 public/location-terms.html 의 날짜, loc_terms_soon 문구를 함께 미룬다.
 */
export const LOCATION_TERMS_URL = 'https://synclink.pages.dev/location-terms.html';

/** 새 판과 진짜 지도가 시작되는 때(한국 시각 2027-01-08 0시) */
export const NEXT_TERMS_AT = Date.parse('2027-01-08T00:00:00+09:00');

/** 새 판이 시행 중인가 — 진짜 지도를 보여도 되는가 */
export function nextTermsStarted(now: number = Date.now()): boolean {
  return now >= NEXT_TERMS_AT;
}

/** 지금 동의하면 기록할 판 */
export function locationTermsVersion(now: number = Date.now()): string {
  return nextTermsStarted(now) ? '2027-01-08' : '2026-12-24';
}
