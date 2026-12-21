/** 위치 약관 페이지 — 앱이 동의로 남기는 판과 서버가 실제로 하는 일이 약관 글과 같은지 */
import { readFileSync } from 'fs';
import { LOCATION_TERMS } from '@/services/coupleLocationService';

jest.mock('@/lib/supabase', () => ({ supabase: {} }));

const html = readFileSync('public/location-terms.html', 'utf8');
const sql = readFileSync('supabase/migrations/095_couple_location_share.sql', 'utf8');

it('동의로 남기는 판 = 약관 시행일', () => {
  expect(html).toContain(`<time datetime="${LOCATION_TERMS.version}">${LOCATION_TERMS.version}</time>`);
  expect(LOCATION_TERMS.url.endsWith('/location-terms.html')).toBe(true);
});

it('보관·알림 기간이 서버와 같다', () => {
  expect(sql).toContain("provided_at < now() - interval '6 months'");
  expect(html).toContain('<strong>6개월</strong>');
  expect(sql).toContain("<= now() - interval '30 days'");
  expect(html).toContain('30일마다 모아서');
});

it('사업자 정보는 저장소에 없다 — 빌드 때 채울 자리만 있다', () => {
  for (const key of ['BIZ_NAME', 'BIZ_ADDR', 'BIZ_TEL', 'BIZ_EMAIL', 'BIZ_OWNER']) expect(html).toContain(`{{${key}}}`);
  expect(html).not.toMatch(/\d{2,4}-\d{3,4}-\d{4}|[\w.]+@[\w.]+\.\w+/);
});
