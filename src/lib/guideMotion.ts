/**
 * guideMotion — 첫 안내(components/couple/guide)의 시간표 계산. 화면 없이 시험할 수 있게 따로 둔다.
 *
 * 장면마다 시계 하나(t, ms)가 0 에서 장면 길이까지 흐르고, 모든 그림은 t 로만 자리를 정한다.
 * → 어느 순간이든 t 만 주면 같은 그림이 나온다(움직임 줄이기의 멈춘 그림도 같은 계산을 쓴다).
 * 'worklet' 이 붙은 함수는 움직임 스레드에서 돈다.
 */

/** 장면 길이(ms)와 «움직임 줄이기»일 때 멈춰 보일 순간 */
export const GUIDE_SCENES = [
  { key: 'phone', ms: 3000, still: 2960 },
  { key: 'link', ms: 4200, still: 3900 },
  { key: 'question', ms: 4200, still: 3900 },
  { key: 'widget', ms: 6000, still: 4300 },
  { key: 'draw', ms: 5600, still: 5000 },
] as const;

export type GuideSceneKey = (typeof GUIDE_SCENES)[number]['key'];

/** 다음 장면 번호 — 마지막 다음은 처음. count = 보여 줄 장면 수 */
export const nextScene = (index: number, count: number): number => (index + 1) % count;

/** t 가 a~b 어디쯤인지 0~1(밖이면 0 또는 1) */
export function seg(t: number, a: number, b: number): number {
  'worklet';
  if (t <= a) return 0;
  if (t >= b) return 1;
  return (t - a) / (b - a);
}

/** 천천히 출발해 천천히 멎는 0~1 */
export function smooth(p: number): number {
  'worklet';
  return p * p * (3 - 2 * p);
}

/** at 부터 320ms 동안 0 → 살짝 넘침 → 1 (종이를 톡 붙이는 느낌) */
export function pop(t: number, at: number): number {
  'worklet';
  const p = seg(t, at, at + 320) - 1;
  return 1 + 2.4 * p * p * p + 1.4 * p * p;
}

/**
 * 시각표를 따라간 값. times 는 커지는 순서, 두 배열의 길이는 같다.
 * @param even - true 면 고른 빠르기(선을 따라 그릴 때), 아니면 시각마다 부드럽게 멎는다
 */
export function track(t: number, times: readonly number[], values: readonly number[], even = false): number {
  'worklet';
  const last = times.length - 1;
  if (t <= (times[0] ?? 0)) return values[0] ?? 0;
  for (let i = 0; i < last; i += 1) {
    const a = times[i] ?? 0;
    const b = times[i + 1] ?? 0;
    if (t < b) {
      const p = (t - a) / (b - a);
      const from = values[i] ?? 0;
      return from + ((values[i + 1] ?? 0) - from) * (even ? p : p * p * (3 - 2 * p));
    }
  }
  return values[last] ?? 0;
}

/** 손으로 그은 선 하나: 그리기용 경로 · 전체 길이 · 손이 따라갈 점들과 그 점까지의 비율(0~1) */
export interface HandLine {
  d: string;
  length: number;
  xs: number[];
  ys: number[];
  at: number[];
}

/** 점들을 잇는다. 난수 대신 번호로 흔들어 언제 그려도 모양이 같다 */
function handLine(points: readonly (readonly [number, number])[], wobble: number): HandLine {
  const xs = points.map(([x], i) => x + Math.sin(i * 2.3) * wobble);
  const ys = points.map(([, y], i) => y + Math.cos(i * 1.7) * wobble);
  const sums = [0];
  for (let i = 1; i < xs.length; i += 1) {
    sums.push((sums[i - 1] ?? 0) + Math.hypot((xs[i] ?? 0) - (xs[i - 1] ?? 0), (ys[i] ?? 0) - (ys[i - 1] ?? 0)));
  }
  const length = sums[sums.length - 1] ?? 0;
  return {
    d: xs.map((x, i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${(ys[i] ?? 0).toFixed(1)}`).join(' '),
    length,
    xs,
    ys,
    at: sums.map((s) => s / length),
  };
}

/** 둥근 네모를 위쪽 가운데에서 시계 방향으로 한 바퀴(끝은 시작을 조금 지나친다 — 손으로 닫은 자국) */
export function phoneLine(x: number, y: number, w: number, h: number, r: number): HandLine {
  const pts: [number, number][] = [];
  const line = (x0: number, y0: number, x1: number, y1: number) => {
    const n = Math.max(1, Math.round(Math.hypot(x1 - x0, y1 - y0) / 16));
    for (let i = 0; i < n; i += 1) pts.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
  };
  const corner = (cx: number, cy: number, from: number) => {
    for (let i = 0; i < 6; i += 1) {
      const a = from + (Math.PI / 2) * (i / 6);
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
    }
  };
  line(x + w / 2, y, x + w - r, y);
  corner(x + w - r, y + r, -Math.PI / 2);
  line(x + w, y + r, x + w, y + h - r);
  corner(x + w - r, y + h - r, 0);
  line(x + w - r, y + h, x + r, y + h);
  corner(x + r, y + h - r, Math.PI / 2);
  line(x, y + h - r, x, y + r);
  corner(x + r, y + r, Math.PI);
  line(x + r, y, x + w / 2 + 10, y);
  pts.push([x + w / 2 + 10, y + 1]);
  return handLine(pts, 0.7);
}

/** 하트를 아래 뾰족한 곳에서 한 바퀴. (cx, cy) = 가운데 · size = 폭 */
export function heartLine(cx: number, cy: number, size: number): HandLine {
  const k = size / 32;
  const pts: [number, number][] = [];
  for (let i = 0; i <= 48; i += 1) {
    const a = Math.PI + (Math.PI * 2 * i) / 48;
    pts.push([
      cx + k * 16 * Math.sin(a) ** 3,
      cy - k * (13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)),
    ]);
  }
  return handLine(pts, 0.8);
}
