/** 내보내기 글 파일 — 회원이 쓴 글이 태그로 살아나지 않고, 없는 것은 빠지고, 보관 기한이 90일인지 */
import { buildArchiveHtml, keepUntil, type CoupleArchive } from '@/lib/coupleArchive';
import type { TFunction } from 'i18next';

const t = ((key: string, o?: Record<string, unknown>) => (o ? `${key}:${Object.values(o).join()}` : key)) as unknown as TFunction;

const ARCHIVE: CoupleArchive = {
  partner: '도윤', started_on: '2026-02-11', photos: [],
  answers: [
    { question: { ko: '첫인상은?', en: 'First impression?', ja: null, zh: null }, mine: '<b>좋았어</b>\n정말', partner: '나도' },
    { question: { ko: '가고 싶은 곳?', en: null, ja: null, zh: null }, mine: '바다', partner: null },
  ],
  drawings: [{ strokes: [{ c: 1, w: 1, p: [0, 0, 10, 10] }], at: '2026-12-21T10:00:00Z', mine: false }],
  letters: [{ body: '<i>오래</i>\n보자', open_on: '2026-12-24', mine: false }],
  events: [
    { title: '저녁 & 영화', start_at: '2026-12-20T10:00:00Z', all_day: false, location: '성수', memo: null, mine: false },
    { title: '여행', start_at: '2026-12-25T00:00:00+09:00', all_day: true, location: null, memo: null, mine: true },
  ],
};

describe('coupleArchive', () => {
  it('끊긴 날에서 90일 뒤가 보관 기한이다', () => {
    expect(keepUntil(new Date(2026, 11, 20, 15).toISOString(), 'ko')).toBe('2027. 3. 20.');
  });

  it('쓴 글의 태그를 글자로 바꾸고 줄바꿈은 지킨다', () => {
    const html = buildArchiveHtml(ARCHIVE, '지우', 'ko', t);
    expect(html).toContain('&lt;b&gt;좋았어&lt;/b&gt;<br>정말');
    expect(html).toContain('저녁 &amp; 영화');
    expect(html).not.toContain('<b>좋았어');
    expect(html).toContain('&lt;i&gt;오래&lt;/i&gt;<br>보자');
  });

  it('질문은 화면 언어로, 번역이 없으면 한국어로', () => {
    const html = buildArchiveHtml(ARCHIVE, 'Jiwoo', 'en', t);
    expect(html).toContain('First impression?');
    expect(html).toContain('가고 싶은 곳?');
  });

  it('상대가 답하지 않은 질문에는 상대 줄이 없고, 하루 종일 일정에는 시각이 없다', () => {
    const html = buildArchiveHtml({ ...ARCHIVE, answers: [ARCHIVE.answers[1]!], drawings: [], letters: [], events: [ARCHIVE.events[1]!] }, '지우', 'ko', t);
    expect(html).not.toContain('class="you"');
    expect(html).toMatch(/<span>2026\. 12\. 2[45]\.<\/span>/);
  });

  it('그림은 파일 안에 그대로 그려 넣는다(바깥 그림 파일을 부르지 않는다)', () => {
    const html = buildArchiveHtml(ARCHIVE, '지우', 'ko', t);
    expect(html).toContain('<path d="M0 0L10 10" stroke="#EE8577"');
    expect(html).not.toMatch(/<img|src=/);
  });

  it('답도 그림도 일정도 없으면 그 제목이 없다', () => {
    const html = buildArchiveHtml({ ...ARCHIVE, answers: [], drawings: [], letters: [], events: [] }, '지우', 'ko', t);
    expect(html).not.toContain('<h2>');
  });
});
