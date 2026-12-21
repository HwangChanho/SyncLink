/** 실시간 그리기 — 획 글이 푸시 한 건에 들어가는지, Swift 두 곳의 선언이 같은지 */
import { readFileSync } from 'fs';
import type { Stroke } from '@/lib/drawing';
import { encodeLive } from '@/lib/liveDrawing';

/** 손으로 쓴 듯 구불구불한 획 — 점 n 개 */
const wiggle = (n: number, seed: number): Stroke => ({
  c: seed % 5, w: 1, p: Array.from({ length: n }, (_, i) => [(i * 17 + seed * 31) % 1001, 500 + 400 * Math.sin(i / 3 + seed)]).flat().map(Math.round),
});

describe('encodeLive', () => {
  it('색·굵기 한 글자씩, 좌표는 36진 두 글자, 획은 점으로 잇는다', () => {
    expect(encodeLive([{ c: 1, w: 2, p: [0, 1000] }, { c: 0, w: 0, p: [35, 36, 700, 36] }])).toBe('1200rs.000z10jg10');
    expect(encodeLive([])).toBe('');
  });

  it('아무리 많이 그려도 3200자를 넘지 않고, 마지막 획은 남는다', () => {
    const strokes = Array.from({ length: 300 }, (_, i) => wiggle(60, i));
    const text = encodeLive(strokes);
    expect(text.length).toBeLessThanOrEqual(3200);
    expect(text.length).toBeGreaterThan(2500);
    expect(text).toMatch(/^[0-9a-z.]+$/);   // 서버가 받는 글자
    const last = strokes[strokes.length - 1]!;
    expect(text.split('.').pop()!.startsWith(`${last.c}${last.w}`)).toBe(true);
  });
});

it('실시간 현황의 자료 모양이 앱 모듈과 위젯에서 같다(다르면 현황이 뜨지 않는다)', () => {
  const shape = (file: string) => readFileSync(file, 'utf8').match(/struct LiveDrawingAttributes: ActivityAttributes \{[\s\S]*?\n\}/)![0]
    .split('\n').filter((l) => /\b(struct|var)\b/.test(l)).map((l) => l.trim());
  const app = shape('modules/live-drawing/ios/LiveDrawingAttributes.swift');
  expect(app).toHaveLength(7);
  expect(shape('targets/widget/LiveDrawing.swift')).toEqual(app);
});

it('서버가 담아 보내는 칸이 Swift 선언과 같다', () => {
  const fn = readFileSync('supabase/functions/live-drawing/index.ts', 'utf8');
  expect(fn).toContain("'attributes-type': 'LiveDrawingAttributes'");
  expect(fn).toMatch(/const state = \{ s: strokes, done: /);
  expect(fn).toMatch(/attributes: \{ name: .*, drawing: title, done: text\.done \}/);
});
