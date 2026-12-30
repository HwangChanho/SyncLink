/** 기념일 기기 알림 맞추기 — 끊긴 상대 알림이 남지 않고, 일정 알림은 건드리지 않는다 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ExpoNotifications from 'expo-notifications';
import type { TFunction } from 'i18next';
import { listAnniversariesOf } from '@/services/coupleAnniversaryService';
import type { CoupleSummary } from '@/services/coupleService';
import { clearMilestoneReminders, setMilestoneRemindersOn, syncMilestoneReminders } from '@/services/milestoneReminderService';

jest.mock('@/services/coupleAnniversaryService', () => ({ listAnniversariesOf: jest.fn() }));
jest.mock('expo-notifications', () => ({
  getAllScheduledNotificationsAsync: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(),
  getPermissionsAsync: jest.fn(),
  scheduleNotificationAsync: jest.fn(),
  SchedulableTriggerInputTypes: { DATE: 'date' },
}));

const N = jest.mocked(ExpoNotifications);
const t = ((key: string) => key) as unknown as TFunction;
const couple = (id: string) => ({ spaceId: id, startedOn: '2026-02-11', partner: { id: `u-${id}`, nickname: id } }) as unknown as CoupleSummary;
const booked = (...ids: string[]) => N.getAllScheduledNotificationsAsync.mockResolvedValue(ids.map((identifier) => ({ identifier })) as never);
const cancelled = () => N.cancelScheduledNotificationAsync.mock.calls.map(([id]) => id);

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  booked();
  N.getPermissionsAsync.mockResolvedValue({ granted: true } as never);
  jest.mocked(listAnniversariesOf).mockResolvedValue([]);
});

it('연결마다 예약하고, 끊긴 상대의 것만 지운다(일정 알림은 그대로)', async () => {
  booked('milestone:gone:2027-01-01:day:days300', 'event-reminder-1');
  await syncMilestoneReminders([couple('a')], t);
  expect(cancelled()).toEqual(['milestone:gone:2027-01-01:day:days300']);
  const ids = N.scheduleNotificationAsync.mock.calls.map(([r]) => r.identifier ?? '');
  expect(ids.length).toBeGreaterThan(0);
  expect(ids.every((id) => id.startsWith('milestone:a:'))).toBe(true);
});

it('상대가 아무도 없으면·껐으면·로그아웃하면 모두 지우고 예약하지 않는다', async () => {
  booked('milestone:a:x');
  await syncMilestoneReminders([], t);
  await setMilestoneRemindersOn(false);
  await syncMilestoneReminders([couple('a')], t);
  await clearMilestoneReminders();
  expect(cancelled()).toEqual(['milestone:a:x', 'milestone:a:x', 'milestone:a:x']);
  expect(N.scheduleNotificationAsync).not.toHaveBeenCalled();
});

it('알림을 허락하지 않았으면 예약하지 않는다', async () => {
  N.getPermissionsAsync.mockResolvedValue({ granted: false } as never);
  await syncMilestoneReminders([couple('a')], t);
  expect(N.scheduleNotificationAsync).not.toHaveBeenCalled();
});

it('읽는 사이 로그아웃하면 늦게 온 결과로 다시 예약하지 않는다', async () => {
  let finish: (v: never[]) => void = () => undefined;
  jest.mocked(listAnniversariesOf).mockReturnValue(new Promise((r) => { finish = r; }));
  const going = syncMilestoneReminders([couple('a')], t);
  await new Promise((r) => { setImmediate(r); });
  await clearMilestoneReminders();
  finish([]);
  await going;
  expect(N.scheduleNotificationAsync).not.toHaveBeenCalled();
});
