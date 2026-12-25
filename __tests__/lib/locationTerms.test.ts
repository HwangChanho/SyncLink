/** locationTerms — 새 약관과 진짜 지도는 같은 때(한국 2027-01-08 0시) 시작하고, 약관 페이지·안내 문구의 날짜도 같다 */
import { readFileSync } from 'fs';
import { locationTermsVersion, NEXT_TERMS_AT, nextTermsStarted } from '@/lib/locationTerms';

it('시행 직전까지는 지금 판과 낙서 지도, 그때부터 새 판과 진짜 지도', () => {
  expect([nextTermsStarted(NEXT_TERMS_AT - 1), locationTermsVersion(NEXT_TERMS_AT - 1)]).toEqual([false, '2026-12-24']);
  expect([nextTermsStarted(NEXT_TERMS_AT), locationTermsVersion(NEXT_TERMS_AT)]).toEqual([true, '2027-01-08']);
});

it('약관 페이지와 안내 문구의 날짜가 같다', () => {
  expect(readFileSync('public/location-terms.html', 'utf8')).toContain('(2027-01-08 시행)');
  expect(readFileSync('src/locales/ko.ts', 'utf8')).toContain("loc_terms_soon: '1월 8일부터");
});
