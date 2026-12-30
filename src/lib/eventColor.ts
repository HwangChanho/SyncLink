/**
 * eventColor — 일정 색(12-30 LEAD «일정 색별로 구분»).
 *
 * 색을 안 고르면 전처럼 넣은 사람 색(나 = 코랄 · 상대 = 하늘)이다. 고르면 점·줄·목록이 그 색으로 보인다.
 * events.color 에는 2.0 전 앱이 넣은 색(운동·과목 색 등)이 남아 있다 → 아래 목록에 있는 색만 «고른 색»으로 본다.
 */
import { CRAYON } from '@/constants/coupleTheme';

/** 고를 수 있는 색 — 나·상대 색(코랄·하늘)과 헷갈리지 않는 크레용 여섯 가지. 이름은 event.form.colors 의 키 */
export const EVENT_COLORS = [
  { value: '#F2B632', name: 'yellow' },
  { value: '#F0935A', name: 'orange' },
  { value: '#F29BB8', name: 'pink' },
  { value: '#84B96B', name: 'green' },
  { value: '#A78FD0', name: 'purple' },
  { value: '#5C7FB8', name: 'navy' },
] as const;

/**
 * 저장된 색이 «고른 색»이면 그 값, 아니면 null(= 넣은 사람 색).
 * @param color - events.color
 */
export function pickedColor(color: string | null | undefined): string | null {
  const value = color?.toUpperCase();
  return EVENT_COLORS.find((c) => c.value === value)?.value ?? null;
}

/**
 * 화면에 칠할 색.
 * @param color - events.color(또는 요약의 color)
 * @param mine  - 내가 넣었나
 */
export function eventTint(color: string | null | undefined, mine: boolean): string {
  return pickedColor(color) ?? (mine ? CRAYON.coral : CRAYON.sky);
}
