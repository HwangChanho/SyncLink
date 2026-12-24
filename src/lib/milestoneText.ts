/** milestoneText — 기념일 이름 한 줄(«300일» · «1주년» · 직접 넣은 이름). 홈 카드·기념일 화면·알림이 같은 말을 쓴다. */
import type { TFunction } from 'i18next';
import type { Milestone } from './coupleMilestones';

export function milestoneLabel(m: Pick<Milestone, 'kind' | 'n' | 'title'>, t: TFunction): string {
  if (m.kind === 'years') return t('couple.h_years', { n: m.n });
  if (m.kind === 'days') return t('couple.h_days', { n: m.n });
  return m.title ?? '';
}
