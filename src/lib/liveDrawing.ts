/**
 * liveDrawing — 그리는 중인 그림을 실시간 현황 푸시에 실을 짧은 글로 줄인다(2.0 단계 D-2).
 *
 * 푸시 한 건은 4KB 까지라 획 배열(JSON)을 그대로 못 싣는다. 형식:
 *   획들을 «.» 로 잇는다 · 획 = 색 한 글자 + 굵기 한 글자 + 좌표마다 36진 두 글자(0~1000 → «00»~«rs»)
 *   예: [{c:1,w:2,p:[0,1000]}] → «1200rs»
 * 읽는 쪽 = 위젯의 Drawing.decode(targets/widget/DrawingShared.swift) — 규칙이 같아야 한다.
 */
import { simplifyPoints, type Stroke } from './drawing';

/** 획 글의 최대 길이 — live-drawing 함수가 받는 한도와 같다(이름·문구가 들어갈 자리를 남긴 값) */
const MAX_LENGTH = 3200;
/** 자리가 모자라면 점점 거칠게 줄인다(좌표 칸 기준). 현황의 그림은 100pt 남짓이라 6~12 는 티가 나지 않는다 */
const TOLERANCES = [6, 12, 20, 32] as const;

/** 한 획 → 글 */
function encodeStroke({ c, w, p }: Stroke, tolerance: number): string {
  return `${c}${w}${simplifyPoints(p, tolerance).map((v) => v.toString(36).padStart(2, '0')).join('')}`;
}

/**
 * 그림을 푸시에 실을 글로 만든다. 가장 거칠게 줄여도 넘치면 오래된 획부터 뺀다(지금 긋는 것이 보이게).
 * @param strokes - 지금까지의 획
 * @returns 3200자 이하
 */
export function encodeLive(strokes: Stroke[]): string {
  let parts: string[] = [];
  for (const tolerance of TOLERANCES) {
    parts = strokes.map((s) => encodeStroke(s, tolerance));
    if (parts.join('.').length <= MAX_LENGTH) return parts.join('.');
  }
  while (parts.join('.').length > MAX_LENGTH) parts.shift();
  return parts.join('.');
}
