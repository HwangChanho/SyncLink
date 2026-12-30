/**
 * milestoneReminderService — 기념일 기기 알림을 예약·정리한다(서버를 거치지 않는다).
 *
 * 예약할 것을 새로 계산해 «없어진 것은 지우고 나머지는 같은 이름으로 다시 예약»한다 —
 * 상대와 끊기거나 기념일·언어를 바꾸면 옛 알림이 남지 않는다.
 * 알림 권한을 여기서 묻지는 않는다(허락한 휴대폰에서만 예약). 웹에는 없다.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ExpoNotifications from 'expo-notifications';
import type { TFunction } from 'i18next';
import { Platform } from 'react-native';
import { MILESTONE_REMINDER_PREFIX, planMilestoneReminders } from '@/lib/milestoneReminders';
import { milestoneLabel } from '@/lib/milestoneText';
import { autoMilestonesOf, loadAutoMilestones } from '@/stores/milestonePrefsStore';
import type { CoupleSummary } from './coupleService';
import { listAnniversariesOf } from './coupleAnniversaryService';

/** 이 휴대폰에서 기념일 알림을 껐나('1' = 끔, 없으면 켬) */
const OFF_KEY = '@uriharu/milestone-reminders-off';

/** 가장 최근 정리 번호 — 앞서 시작한 정리가 늦게 끝나 새 예약을 되돌리지 않게 */
let run = 0;

/** @returns 기념일 알림이 켜져 있나(기본 켬) */
export async function milestoneRemindersOn(): Promise<boolean> {
  return (await AsyncStorage.getItem(OFF_KEY)) !== '1';
}

/** 켜고 끄는 값만 저장한다 — 이어서 syncMilestoneReminders 를 불러야 예약이 바뀐다 */
export async function setMilestoneRemindersOn(on: boolean): Promise<void> {
  if (on) await AsyncStorage.removeItem(OFF_KEY);
  else await AsyncStorage.setItem(OFF_KEY, '1');
}

/** 예약된 기념일 알림 중 keep 에 없는 것을 지운다 */
async function cancelExcept(keep: ReadonlySet<string>): Promise<void> {
  const scheduled = await ExpoNotifications.getAllScheduledNotificationsAsync();
  await Promise.all(scheduled
    .filter((n) => n.identifier.startsWith(MILESTONE_REMINDER_PREFIX) && !keep.has(n.identifier))
    .map((n) => ExpoNotifications.cancelScheduledNotificationAsync(n.identifier)));
}

/** 기념일 알림을 모두 지운다 — 로그아웃·탈퇴 */
export async function clearMilestoneReminders(): Promise<void> {
  if (Platform.OS === 'web') return;
  run += 1;
  await cancelExcept(new Set());
}

/**
 * 연결들에 맞게 기념일 알림을 다시 맞춘다.
 * @param couples - 상대가 있는 연결 전부(끊긴 것은 빠져 있다)
 * @param t       - 번역 함수(예약할 때의 언어로 글이 정해진다)
 */
export async function syncMilestoneReminders(couples: readonly CoupleSummary[], t: TFunction): Promise<void> {
  if (Platform.OS === 'web') return;
  const mine = ++run;
  if (couples.length === 0 || !(await milestoneRemindersOn())) {
    if (mine === run) await cancelExcept(new Set());
    return;
  }
  if (!(await ExpoNotifications.getPermissionsAsync()).granted) return;

  const [custom] = await Promise.all([listAnniversariesOf(couples.map((c) => c.spaceId)), loadAutoMilestones()]);
  if (mine !== run) return;
  const plan = planMilestoneReminders(couples.map((c) => ({
    spaceId: c.spaceId, startedOn: c.startedOn, anniversaries: custom.filter((a) => a.spaceId === c.spaceId),
    auto: autoMilestonesOf(c.spaceId),
  })));
  await cancelExcept(new Set(plan.map((r) => r.id)));
  for (const r of plan) {
    if (mine !== run) return;
    const label = milestoneLabel(r.milestone, t);
    const partner = couples.find((c) => c.spaceId === r.spaceId)?.partner?.nickname || t('couple.q_partner_default');
    await ExpoNotifications.scheduleNotificationAsync({
      identifier: r.id,
      content: {
        title: r.before === 0 ? t('couple.h_today_is', { label })
          : r.before === 1 ? t('couple.r_tomorrow', { label }) : t('couple.r_before', { label, n: r.before }),
        body: t('couple.r_with', { name: partner }),
        data: { type: 'milestone', space_id: r.spaceId, before: r.before },
        sound: true,
      },
      trigger: { type: ExpoNotifications.SchedulableTriggerInputTypes.DATE, date: r.at },
    });
  }
}
