/** 이 휴대폰의 위치 보내기 — 멈춤·간격·꺼짐·동의(보낼 때마다 알림)를 지키는지 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { LOCATION_NOTICE, PAUSED_BY_HAND } from '@/lib/coupleLocation';
import { defineLocationTask, leaveLocation, pauseLocation, readDeviceShares, resumeLocation, turnOffLocation, turnOnLocation } from '@/lib/locationShare';
import * as service from '@/services/coupleLocationService';

jest.mock('@react-native-async-storage/async-storage', () => require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('expo-notifications', () => ({ scheduleNotificationAsync: jest.fn(), setNotificationChannelAsync: jest.fn(), AndroidImportance: { LOW: 4 } }));
jest.mock('expo-location', () => ({
  Accuracy: { Balanced: 3, High: 4 },
  getProviderStatusAsync: jest.fn(async () => ({ networkAvailable: false })),
  requestForegroundPermissionsAsync: jest.fn(async () => ({ granted: true })),
  requestBackgroundPermissionsAsync: jest.fn(async () => ({ granted: false })),
  startLocationUpdatesAsync: jest.fn(async () => undefined),
  stopLocationUpdatesAsync: jest.fn(async () => undefined),
  hasStartedLocationUpdatesAsync: jest.fn(async () => true),
  getCurrentPositionAsync: jest.fn(async () => { throw new Error('실내'); }),
}));
jest.mock('@/lib/errorLogger', () => ({ logError: jest.fn() }));
jest.mock('@/lib/i18n', () => ({ __esModule: true, default: { t: (k: string) => k } }));
jest.mock('@/services/coupleLocationService', () => ({
  startSharing: jest.fn(async () => undefined), stopSharing: jest.fn(async () => undefined), putLocation: jest.fn(async (ids: string[]) => ids),
  listSharingSpaces: jest.fn(async () => ['s']),
}));

/** 상대 's' 에게 보내는 상태 */
const readShare = async () => (await readDeviceShares())['s'] ?? null;
const put = service.putLocation as jest.Mock;
const T = 1_800_000_000_000;
/** OS 가 위치를 준 것처럼 작업을 부른다 */
const move = async (ms: number) => {
  const task = (TaskManager.defineTask as jest.Mock).mock.calls[0]![1];
  await task({ data: { locations: [{ timestamp: T + ms, coords: { latitude: 37, longitude: 127, accuracy: 30 } }] }, error: null });
};

beforeAll(() => defineLocationTask());
beforeEach(async () => { await AsyncStorage.clear(); put.mockClear(); jest.spyOn(Date, 'now').mockReturnValue(T); });
afterEach(() => { jest.restoreAllMocks(); });

it('권한을 안 주면 서버에 아무것도 남기지 않는다', async () => {
  (Location.requestForegroundPermissionsAsync as jest.Mock).mockResolvedValueOnce({ granted: false });
  expect(await turnOnLocation('s', '도윤', true)).toBe(false);
  expect(service.startSharing).not.toHaveBeenCalled();
  expect(await readShare()).toBeNull();
});

it('켠 뒤 움직이면 보내고, 30초 안에 또 온 것은 버린다', async () => {
  expect(await turnOnLocation('s', '도윤', true)).toBe(true);
  await move(0); await move(10_000); await move(30_000);
  expect(put.mock.calls.map(([, p]) => p.at - T)).toEqual([0, 30_000]);
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
});

it('모아서 알림에 동의하지 않았으면 보낼 때마다 알린다 — 30초마다일 수 있으니 울리지 않게', async () => {
  await turnOnLocation('s', '도윤', false);
  await move(0);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(expect.objectContaining({
    identifier: LOCATION_NOTICE, content: expect.objectContaining({ interruptionLevel: 'passive' }),
  }));
});

it('Android 에서 «위치 정확도»를 꺼 둔 사람은 GPS 로 잰다(아니면 위치가 영영 안 온다)', async () => {
  const start = Location.startLocationUpdatesAsync as jest.Mock;
  const accuracy = async (os: typeof Platform.OS) => {
    const original = Platform.OS;
    Platform.OS = os;
    start.mockClear();
    await turnOnLocation('s', '도윤', true);
    Platform.OS = original;
    return start.mock.calls[0]![1].accuracy;
  };
  expect(await accuracy('android')).toBe(Location.Accuracy.High);
  expect(await accuracy('ios')).toBe(Location.Accuracy.Balanced);
  (Location.getProviderStatusAsync as jest.Mock).mockResolvedValue({ networkAvailable: true });
  expect(await accuracy('android')).toBe(Location.Accuracy.Balanced);
});

it('멈춘 동안은 보내지 않고, 시간이 지나면 저절로 이어진다', async () => {
  await turnOnLocation('s', '도윤', true);
  await pauseLocation('s', T + 60_000);
  await move(40_000);
  expect(put).not.toHaveBeenCalled();
  (Date.now as jest.Mock).mockReturnValue(T + 60_000);
  await move(61_000);
  expect(put).toHaveBeenCalledTimes(1);
  expect((await readShare())?.pausedUntil).toBeNull();
});

it('보내는 사이에 멈추면 멈춤이 지워지지 않는다', async () => {
  await turnOnLocation('s', '도윤', true);
  put.mockImplementationOnce(async () => { await pauseLocation('s', PAUSED_BY_HAND); return ['s']; });
  await move(0);
  expect((await readShare())?.pausedUntil).toBe(PAUSED_BY_HAND);
  await resumeLocation('s');
  expect((await readShare())?.pausedUntil).toBeNull();
});

it('서버에서 꺼져 있으면(다른 기기·연결 끊김) 이 휴대폰도 멈춘다', async () => {
  await turnOnLocation('s', '도윤', true);
  put.mockResolvedValueOnce([]);
  await move(0);
  expect(await readShare()).toBeNull();
  expect(Location.stopLocationUpdatesAsync).toHaveBeenCalled();
});

it('로그아웃 — 서버가 실패해도 휴대폰은 멈춘다', async () => {
  await turnOnLocation('s', '도윤', true);
  (service.stopSharing as jest.Mock).mockRejectedValueOnce(new Error('끊김'));
  await leaveLocation();
  expect(await readShare()).toBeNull();
});

it('상대마다 따로 — 멈춘 상대는 빼고 보내고, 한쪽을 꺼도 다른 쪽은 이어진다', async () => {
  await turnOnLocation('s', '도윤', true);
  await turnOnLocation('s2', '지우', true);
  await move(0);
  await pauseLocation('s2', PAUSED_BY_HAND);
  await move(30_000);
  (Location.stopLocationUpdatesAsync as jest.Mock).mockClear();
  await turnOffLocation('s');
  // 남은 한 명도 손으로 멈춘 상태라 재기가 멈춘다. 다시 켜면 그 상대에게만 간다
  expect(Location.stopLocationUpdatesAsync).toHaveBeenCalled();
  await resumeLocation('s2');
  await move(60_000);
  expect(put.mock.calls.map(([ids]) => ids)).toEqual([['s', 's2'], ['s'], ['s2']]);
  expect(service.stopSharing).toHaveBeenLastCalledWith('s');
});

it('2.0 기록을 옮기는 사이에 누른 멈춤이 되돌아가지 않는다', async () => {
  await AsyncStorage.setItem('@uriharu/location-share/v1', JSON.stringify({ partnerName: '도윤', digest: true, pausedUntil: null, sentAt: 0 }));
  // 화면이 읽는 일과 멈추기가 겹친다 — 먼저 시작한 이관이 늦게 끝나게 한다
  (service.listSharingSpaces as jest.Mock).mockImplementationOnce(() => new Promise((done) => { setTimeout(() => done(['s']), 20); }));
  await Promise.all([readDeviceShares(), pauseLocation('s', PAUSED_BY_HAND)]);
  expect((await readShare())?.pausedUntil).toBe(PAUSED_BY_HAND);
});

it('2.0 에서 켜 둔 사람은 그 상대에게 그대로 이어진다', async () => {
  await AsyncStorage.setItem('@uriharu/location-share/v1', JSON.stringify({ partnerName: '도윤', digest: true, pausedUntil: null, sentAt: 0 }));
  (service.listSharingSpaces as jest.Mock).mockRejectedValueOnce(new Error('끊김'));
  await move(0); // 못 읽었으면 이번 위치만 버린다
  expect(put).not.toHaveBeenCalled();
  await move(1000);
  expect(put.mock.calls[0]![0]).toEqual(['s']);
  expect(await AsyncStorage.getItem('@uriharu/location-share/v1')).toBeNull();
});
