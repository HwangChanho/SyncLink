/**
 * drawing — 손글씨 그림의 자료 모양과 계산(2.0 단계 D-2). 화면·위젯·내보내기가 모두 이 모양을 그린다.
 *
 * 그림 = 획 배열. 획 = { c: 색 번호, w: 굵기 번호, p: [x,y,x,y…] } — 좌표는 0~1000 정사각형(기기 크기와 무관).
 * 이미지 파일을 만들지 않는다: 저장이 가볍고, 어느 크기로 그려도 또렷하고, 잠금 화면에서는 한 색으로 바꿔 그릴 수 있다.
 * 🔴 색·굵기 순서는 서버에 저장된 그림의 뜻이다 — 순서를 바꾸지 말고 뒤에만 더한다.
 *    같은 값이 targets/widget/DrawingShared.swift 에도 있다(iOS 위젯).
 */
import { CRAYON } from '@/constants/coupleTheme';

/** 좌표 칸 크기 */
export const DRAW_SIZE = 1000;
/** 크레용 5색 — 잉크·코랄·하늘·버터·연두(시안 mock-draw ①) */
export const DRAW_COLORS = [CRAYON.ink, CRAYON.coral, CRAYON.sky, CRAYON.butter, '#B7D7AE'] as const;
/** 굵기 3단계(좌표 칸 기준) */
export const DRAW_WIDTHS = [10, 20, 38] as const;
/** 잠금 화면 위젯(가로로 긴 칸, 약 2.27:1)에 보이는 띠 — 위에서 y 부터 높이 h(좌표 칸 기준). iOS 위젯도 이 띠만 그린다 */
export const LOCK_BAND = { y: 280, h: 440 } as const;
/** 한 그림의 최대 획 수 — 서버 검사(092, 600)보다 낮게 잡아 «보내기»가 거절되지 않게 */
const MAX_STROKES = 500;
/** 한 그림의 최대 크기 — 서버 검사(083, pg_column_size 200,000바이트)보다 조금 낮게 */
const MAX_BYTES = 195_000;
/** 서버(jsonb)에서 획 하나·좌표 하나가 차지하는 바이트(12-21 운영 DB 에서 잰 값). 글자 수보다 훨씬 크다 */
const STROKE_BYTES = 56;
const COORD_BYTES = 12;
/** 획을 줄일 때 허용하는 어긋남(좌표 칸 기준) — 2/1000 이면 폰 화면에서 1px 아래 */
const SIMPLIFY_TOLERANCE = 2;

/** 획 하나 */
export interface Stroke {
  c: number;
  w: number;
  p: number[];
}

/**
 * 종이가 가득 찼는지 — 더 그으면 서버가 받지 않는다.
 * @param strokes - 새 획까지 넣은 획들
 * @returns 한도를 넘으면 true
 */
export function isOverLimit(strokes: Stroke[]): boolean {
  const bytes = strokes.reduce((sum, s) => sum + STROKE_BYTES + s.p.length * COORD_BYTES, 0);
  return strokes.length > MAX_STROKES || bytes > MAX_BYTES;
}

/** 아직 그림이 없을 때 보이는 본보기 — 크레용 하트와 반짝이(빈 낙서장·빈 위젯). iOS 위젯에도 같은 값이 있다 */
export const SAMPLE_DRAWING: Stroke[] = [
  { c: 1, w: 2, p: [500, 780, 330, 610, 250, 470, 270, 340, 380, 290, 470, 330, 500, 400, 530, 330, 620, 290, 730, 340, 750, 470, 670, 610, 500, 780] },
  { c: 2, w: 1, p: [170, 300, 110, 270] },
  { c: 2, w: 1, p: [160, 420, 90, 430] },
  { c: 2, w: 1, p: [830, 300, 890, 270] },
  { c: 2, w: 1, p: [840, 420, 910, 430] },
];

/** 점 (px,py)에서 선분 (ax,ay)-(bx,by) 까지 거리의 제곱 */
function distanceSq(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const k = len === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len));
  return (px - ax - k * dx) ** 2 + (py - ay - k * dy) ** 2;
}

/**
 * 손가락이 지나간 점들을 모양이 달라지지 않는 만큼만 남긴다(Douglas–Peucker) + 정수로 반올림.
 * @param points    - [x,y,x,y…]
 * @param tolerance - 허용 어긋남(좌표 칸 기준)
 * @returns 줄인 점들(처음과 끝은 늘 남는다)
 */
export function simplifyPoints(points: number[], tolerance: number = SIMPLIFY_TOLERANCE): number[] {
  const n = points.length / 2;
  const at = (i: number): [number, number] => [points[i * 2] ?? 0, points[i * 2 + 1] ?? 0];
  const keep = new Array<boolean>(n).fill(false);
  keep[0] = true;
  keep[n - 1] = true;
  // 되부름 대신 할 일 목록으로 — 긴 획에서도 깊어지지 않는다
  const todo: [number, number][] = [[0, n - 1]];
  for (let range = todo.pop(); range; range = todo.pop()) {
    const [from, to] = range;
    const [ax, ay] = at(from);
    const [bx, by] = at(to);
    let far = -1;
    let max = tolerance * tolerance;
    for (let i = from + 1; i < to; i += 1) {
      const [x, y] = at(i);
      const d = distanceSq(x, y, ax, ay, bx, by);
      if (d > max) { max = d; far = i; }
    }
    if (far > 0) {
      keep[far] = true;
      todo.push([from, far], [far, to]);
    }
  }
  const out: number[] = [];
  for (let i = 0; i < n; i += 1) {
    if (keep[i]) out.push(Math.round(at(i)[0]), Math.round(at(i)[1]));
  }
  return out;
}

/**
 * 점들 → 매끄러운 SVG 경로. 이웃한 두 점의 가운데를 잇고 점을 조절점으로 쓴다(꺾임이 둥글어진다).
 * @param p - [x,y,x,y…]
 * @returns path d. 점 하나면 그 자리에 찍힌 점
 */
export function strokePath(p: number[]): string {
  const x0 = p[0] ?? 0;
  const y0 = p[1] ?? 0;
  if (p.length <= 2) return `M${x0} ${y0}h0.1`;
  let d = `M${x0} ${y0}`;
  for (let i = 2; i < p.length - 2; i += 2) {
    const x = p[i] ?? 0;
    const y = p[i + 1] ?? 0;
    d += `Q${x} ${y} ${(x + (p[i + 2] ?? 0)) / 2} ${(y + (p[i + 3] ?? 0)) / 2}`;
  }
  return `${d}L${p[p.length - 2]} ${p[p.length - 1]}`;
}

/**
 * 지우개 — 닿은 획을 통째로 뺀다(흰 색으로 덧칠하면 잠금 화면에서 지운 자리가 보인다).
 * @param strokes - 지금 획들
 * @param x,y     - 지우개 자리(좌표 칸)
 * @param radius  - 지우개 반지름
 * @returns 닿은 것이 없으면 받은 배열 그대로(다시 그리지 않게)
 */
export function eraseAt(strokes: Stroke[], x: number, y: number, radius: number): Stroke[] {
  const left = strokes.filter(({ p, w }) => {
    const reach = (radius + (DRAW_WIDTHS[w] ?? 0) / 2) ** 2;
    if (p.length <= 2) return distanceSq(x, y, p[0] ?? 0, p[1] ?? 0, p[0] ?? 0, p[1] ?? 0) > reach;
    for (let i = 0; i + 3 < p.length; i += 2) {
      if (distanceSq(x, y, p[i] ?? 0, p[i + 1] ?? 0, p[i + 2] ?? 0, p[i + 3] ?? 0) <= reach) return false;
    }
    return true;
  });
  return left.length === strokes.length ? strokes : left;
}

/**
 * 그림 → 독립된 SVG 글(Android 위젯 · 내보내기 파일).
 * @param strokes - 획들
 * @returns <svg> 글
 */
export function drawingSvg(strokes: Stroke[]): string {
  const paths = strokes.map((s) =>
    `<path d="${strokePath(s.p)}" stroke="${DRAW_COLORS[s.c] ?? CRAYON.ink}" stroke-width="${DRAW_WIDTHS[s.w] ?? DRAW_WIDTHS[1]}"/>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${DRAW_SIZE} ${DRAW_SIZE}"><g fill="none" stroke-linecap="round" stroke-linejoin="round">${paths}</g></svg>`;
}
