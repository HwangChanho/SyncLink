/**
 * milestoneReminders — 기념일 기기 알림을 «언제 몇 개» 예약할지 고른다(계산만, 예약은 services/milestoneReminderService).
 *
 * 기념일마다 두 번: 7일 전 아침 9시(준비할 시간) · 그날 아침 9시. 이미 지난 시각은 뺀다.
 */
import { parseLocalDate } from './coupleDays';
import { upcomingMilestones, type AutoMilestones, type Milestone, type MilestoneAnniversary } from './coupleMilestones';

/** 알림 시각(기기 시간) — 자정에 울리지 않게 일정 알림과 같은 9시 */
const HOUR = 9;
/** 미리 알리는 날 수 */
const DAYS_BEFORE = 7;
/** 예약 상한 — iOS 는 앱 하나에 64개까지만 받고, 일정 알림과 나눠 쓴다. 가까운 것부터 */
const MAX_REMINDERS = 30;
/** 예약 이름 앞부분 — 기념일 알림만 골라 지울 때 쓴다 */
export const MILESTONE_REMINDER_PREFIX = 'milestone:';

export interface MilestoneReminder {
  /** 같은 기념일이면 늘 같은 이름 — 다시 예약해도 두 번 울리지 않는다 */
  id: string;
  spaceId: string;
  milestone: Milestone;
  when: 'week' | 'day';
  at: Date;
}

/**
 * @param couples - 연결마다 공간 id · 사귄 날 · 직접 넣은 기념일 · 저절로 세는 것 중 켠 것(없으면 전부)
 * @param now     - 지금(시험용 주입)
 * @returns 예약할 알림(가까운 것부터, 최대 30개)
 */
export function planMilestoneReminders(
  couples: readonly { spaceId: string; startedOn: string | null; anniversaries: readonly MilestoneAnniversary[]; auto?: AutoMilestones }[],
  now: Date = new Date(),
): MilestoneReminder[] {
  const out: MilestoneReminder[] = [];
  for (const c of couples) {
    for (const milestone of upcomingMilestones(c.startedOn, c.anniversaries, now, c.auto)) {
      const day = parseLocalDate(milestone.date);
      if (!day) continue;
      for (const when of ['week', 'day'] as const) {
        const at = new Date(day.getFullYear(), day.getMonth(), day.getDate() - (when === 'week' ? DAYS_BEFORE : 0), HOUR);
        if (at <= now) continue;
        const name = `${milestone.kind}${milestone.n}${milestone.title ?? ''}`;
        out.push({ id: `${MILESTONE_REMINDER_PREFIX}${c.spaceId}:${milestone.date}:${when}:${name}`, spaceId: c.spaceId, milestone, when, at });
      }
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, MAX_REMINDERS);
}
