/**
 * 오늘의 질문 일본어·중국어 손글씨 글꼴 만들기(2.0 단계 E).
 *
 * 원본(Yomogi 4.0MB · ZCOOL KuaiLe 1.5MB)을 통째로 넣지 않고 **질문에 쓰인 글자만** 남긴다.
 *   입력  supabase/migrations/*_couple_questions_*.sql 의 일·중 본문 + 가나·문장부호·숫자
 *   출력  assets/fonts/QuestionJa.ttf · QuestionZh.ttf · src/constants/questionGlyphs.ts(들어 있는 글자)
 *
 * 언제: 일·중 질문을 더하거나 고쳤을 때. 안 돌려도 앱은 깨지지 않는다 — 글꼴에 없는 글자가 든 질문은
 *   본문 글꼴로 그린다(questionFontFor). 예: 앱을 업데이트하지 않은 사람에게 새 질문이 왔을 때.
 *
 * 쓰는 법(원본 글꼴과 도구는 저장소에 두지 않으므로 빈 폴더에 먼저 설치):
 *   cd <빈 폴더> && npm init -y && npm i @expo-google-fonts/yomogi@0.4.2 @expo-google-fonts/zcool-kuaile@0.4.2 subset-font fontkit
 *   node scripts/build-question-fonts.mjs <그 폴더>
 */
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';

const toolDir = process.argv[2];
if (!toolDir) throw new Error('원본 글꼴을 설치한 폴더를 넘겨 주세요(파일 위쪽 설명 참고)');
const need = createRequire(resolve(toolDir, 'package.json'));
const subsetFont = need('subset-font').default ?? need('subset-font');
const fontkit = need('fontkit');

/** 마이그레이션의 (번호, '한', '영', '일', '중') 줄에서 본문 네 개를 뽑는다 */
const rows = readdirSync('supabase/migrations')
  .filter((f) => /_couple_questions_/.test(f))
  .flatMap((f) => readFileSync(`supabase/migrations/${f}`, 'utf8').split('\n'))
  .filter((l) => /^ {2}\(\d+, '/.test(l))
  .map((l) => [...l.matchAll(/'((?:[^']|'')*)'/g)].map((m) => m[1].replace(/''/g, "'")));
if (rows.length === 0 || rows.some((r) => r.length !== 4)) throw new Error('질문 줄을 읽지 못했습니다');

/** 유니코드 구간의 글자를 이어 붙인다 */
const range = (from, to) => Array.from({ length: to - from + 1 }, (_, i) => String.fromCodePoint(from + i)).join('');
const ASCII = range(0x20, 0x7e);
const FONTS = [
  { name: 'JA', column: 2, extra: `${range(0x3041, 0x3096)}${range(0x30a1, 0x30fc)}、。？！「」・〜…`, from: '@expo-google-fonts/yomogi/400Regular/Yomogi_400Regular.ttf', to: 'QuestionJa.ttf' },
  { name: 'ZH', column: 3, extra: '，。？！、“”：…', from: '@expo-google-fonts/zcool-kuaile/400Regular/ZCOOLKuaiLe_400Regular.ttf', to: 'QuestionZh.ttf' },
];

const glyphs = {};
for (const { name, column, extra, from, to } of FONTS) {
  const source = readFileSync(need.resolve(from));
  const font = fontkit.create(source);
  const inQuestions = new Set(rows.map((r) => r[column]).join(''));
  const missing = [...inQuestions].filter((ch) => !font.hasGlyphForCodePoint(ch.codePointAt(0)));
  if (missing.length > 0) console.warn(`⚠️ ${name}: 원본 글꼴에 없는 글자 ${missing.join(' ')} — 이 글자가 든 질문은 본문 글꼴로 나옵니다`);
  const chars = [...new Set([...inQuestions, ...extra, ...ASCII])]
    .filter((ch) => font.hasGlyphForCodePoint(ch.codePointAt(0))).sort().join('');
  const out = await subsetFont(source, chars, { targetFormat: 'sfnt' });
  writeFileSync(`assets/fonts/${to}`, out);
  glyphs[name] = chars;
  console.log(`${to}: 글자 ${[...chars].length}개 · ${(out.length / 1024).toFixed(0)}KB`);
}

writeFileSync('src/constants/questionGlyphs.ts', `/** 질문 글꼴에 들어 있는 글자 — scripts/build-question-fonts.mjs 가 만든다. 손으로 고치지 않는다. */
export const QUESTION_GLYPHS_JA = ${JSON.stringify(glyphs.JA)};
export const QUESTION_GLYPHS_ZH = ${JSON.stringify(glyphs.ZH)};
`);
