/** 오늘의 질문 첫 묶음(094) — 네 언어가 다 있고, 일·중 본문은 전용 글꼴로 온전히 그려진다 */
import { readFileSync, readdirSync } from 'fs';
import { BRAND_FONT, questionFontFor } from '@/constants/fonts';
import ja from '@/locales/ja';
import zh from '@/locales/zh';

const rows = readdirSync('supabase/migrations').filter((f) => /_couple_questions_/.test(f))
  .flatMap((f) => readFileSync(`supabase/migrations/${f}`, 'utf8').split('\n'))
  .filter((l) => /^ {2}\(\d+, '/.test(l))
  .map((l) => ({
    id: Number(l.match(/\d+/)![0]),
    body: [...l.matchAll(/'((?:[^']|'')*)'/g)].map((m) => m[1]!.replace(/''/g, "'")),
  }));

it('번호가 1부터 빠짐없이 이어지고 네 언어가 다 있다', () => {
  expect(rows).toHaveLength(120);
  expect(rows.map((r) => r.id)).toEqual(rows.map((_, i) => i + 1));
  rows.forEach((r) => { expect(r.body).toHaveLength(4); r.body.forEach((b) => expect(b.trim().length).toBeGreaterThan(0)); });
});

it('본문이 카드 한 장에 들어가는 길이다', () => {
  const longest = [0, 1, 2, 3].map((l) => Math.max(...rows.map((r) => r.body[l]!.length)));
  expect(longest[0]).toBeLessThanOrEqual(30);
  expect(longest[1]).toBeLessThanOrEqual(80);
  expect(longest[2]).toBeLessThanOrEqual(30);
  expect(longest[3]).toBeLessThanOrEqual(30);
});

it('일본어·중국어 본문의 모든 글자가 전용 글꼴에 있다(없으면 build-question-fonts.mjs 를 다시)', () => {
  expect(rows.filter((r) => questionFontFor('ja', r.body[2]!) !== BRAND_FONT.questionJa).map((r) => r.body[2])).toEqual([]);
  expect(rows.filter((r) => questionFontFor('zh', r.body[3]!) !== BRAND_FONT.questionZh).map((r) => r.body[3])).toEqual([]);
  // 로그인 전 예시 화면
  expect(questionFontFor('ja', ja.couple.demo_q)).toBe(BRAND_FONT.questionJa);
  expect(questionFontFor('zh', zh.couple.demo_q)).toBe(BRAND_FONT.questionZh);
});

it('글꼴에 없는 글자가 있으면 섞지 않고 본문 글꼴로, 한·영은 개구로', () => {
  expect(questionFontFor('ja', '鰻は好き？')).toBeUndefined();
  expect(questionFontFor('zh', '你喜欢鳗鱼吗？')).toBeUndefined();
  expect(questionFontFor('ko', '무엇이든')).toBe(BRAND_FONT.display);
  expect(questionFontFor('en', 'Anything')).toBe(BRAND_FONT.display);
});
