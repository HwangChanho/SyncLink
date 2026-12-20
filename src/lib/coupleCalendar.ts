/**
 * coupleCalendar — 둘의 캘린더(2.0 · LEAD 12-21 «달 한 장 + 자연어 입력») 달력 칸 계산.
 *
 * 한 장 = 일요일부터 시작하는 주들. 첫 주 앞의 빈칸은 null, 마지막 주 뒤는 채우지 않는다(시안 그대로).
 */
import type { TFunction } from 'i18next';
import { formatLocalDate } from './coupleDays';
import type { DayMilestone } from './coupleMilestones';

/** 달력 한 칸 — 'YYYY-MM-DD' 또는 빈칸(null) */
export type MonthCell = string | null;

/**
 * 한 달의 주들.
 *
 * @param year   - 연도
 * @param month0 - 달(0 = 1월)
 * @returns 주(7칸 이하) 배열. 첫 주는 앞을 null 로 채워 요일을 맞춘다
 */
export function monthWeeks(year: number, month0: number): MonthCell[][] {
  const cells: MonthCell[] = [];
  // 1일의 요일(0 = 일요일)만큼 앞을 비운다
  const lead = new Date(year, month0, 1).getDay();
  for (let i = 0; i < lead; i++) cells.push(null);
  const lastDay = new Date(year, month0 + 1, 0).getDate();
  for (let d = 1; d <= lastDay; d++) cells.push(formatLocalDate(new Date(year, month0, d)));

  const weeks: MonthCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/**
 * 달을 n 만큼 옮긴다.
 *
 * @param year   - 연도
 * @param month0 - 달(0 = 1월)
 * @param delta  - 옮길 달 수(음수 = 이전)
 * @returns 옮긴 { year, month0 }
 */
export function shiftMonth(year: number, month0: number, delta: number): { year: number; month0: number } {
  const d = new Date(year, month0 + delta, 1);
  return { year: d.getFullYear(), month0: d.getMonth() };
}

/**
 * 기념일 표시 → 칸·날짜 카드에 쓸 짧은 이름(«1주년»·«300일»·직접 넣은 이름).
 *
 * @param m - 그날 기념일
 * @param t - 번역 함수(couple.h_years·h_days 문구를 쓴다)
 * @returns 짧은 이름
 */
export function milestoneLabel(m: DayMilestone, t: TFunction): string {
  if (m.kind === 'years') return t('couple.h_years', { n: m.n });
  if (m.kind === 'days') return t('couple.h_days', { n: m.n });
  return m.title ?? '';
}
