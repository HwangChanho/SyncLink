/**
 * locationShare — 이 휴대폰에서 위치를 재서 올리는 일(2.0 단계 L · 네이티브 전용).
 *
 *   켜기   → 권한 → 서버 동의 → 위치 재기 시작 → 첫 위치 바로 보내기
 *   재기   → 100m 움직일 때마다 OS 가 작업을 깨운다 → 멈춤·간격을 보고 서버로
 *   멈추기 → 이 휴대폰만 안다(서버·상대에게 알리지 않는다 — LEAD 12-20). 상대에게는 멈추기 전 자리가 보인다
 *   끄기   → 서버의 위치·내역까지 지운다
 * 상대마다 따로 켜고 멈춘다(097). 재는 일은 하나고, 보낼 때 켜 둔 상대들에게 한꺼번에 보낸다.
 *
 * iOS     : «항상 허용»이면 앱이 꺼져도 크게 움직일 때 OS 가 다시 깨운다. «사용 중»만 허용해도 앱이 떠 있는 동안은 이어진다.
 * Android : 늘 떠 있는 알림(포그라운드 서비스)으로 잰다 → «항상 허용» 권한을 묻지 않는다. 휴대폰을 껐다 켜면 앱을 열 때 이어진다.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';
import { CRAYON } from '@/constants/coupleTheme';
import { listSharingSpaces, putLocation, setDigest, startSharing, stopSharing } from '@/services/coupleLocationService';
import { isPaused, LOCATION_NOTICE, PAUSED_BY_HAND, SEND_GAP_MS } from './coupleLocation';
import { logError } from './errorLogger';
import i18next from './i18n';

const TASK = 'couple-location';
/** Android 알림 갈래 — 앱 이름만 있는 기본 갈래는 화면 위로 튀어나오고 울린다 */
const QUIET_CHANNEL = 'couple-location-quiet';
const KEY = '@uriharu/location-share/v2';
/** 상대가 한 사람뿐이던 때(2.0)의 기록 — 어느 상대인지 적혀 있지 않다 */
const OLD_KEY = '@uriharu/location-share/v1';

/** 이 휴대폰이 한 상대에게 보내는 상태(서버와 별개) */
export interface DeviceShare {
  partnerName: string;
  /** 내역을 모아서 받기로 했나 — 아니면 보낼 때마다 이 휴대폰이 알린다 */
  digest: boolean;
  /** 멈춤이 끝나는 때(ms) · PAUSED_BY_HAND = 다시 켤 때까지 · null = 안 멈춤 */
  pausedUntil: number | null;
  /** 마지막으로 보낸 위치의 시각(ms) */
  sentAt: number;
}

/** 공간 id → 상태. 없는 공간은 이 휴대폰에서 안 켰다 */
type DeviceShares = Record<string, DeviceShare>;

/** 기기의 기록을 읽는다(2.0 기록이 남았으면 옮긴다). 옮길 때 쓰기도 하므로 아래 줄(queue) 안에서만 부른다 */
async function load(): Promise<DeviceShares> {
  const raw = await AsyncStorage.getItem(KEY);
  if (raw) return JSON.parse(raw) as DeviceShares;
  const old = await AsyncStorage.getItem(OLD_KEY);
  if (!old) return {};
  // 2.0 은 한 사람에게만 켤 수 있었다 → 서버에 남은 내 위치 한 줄이 그 상대다
  const [spaceId] = await listSharingSpaces();
  const shares: DeviceShares = spaceId ? { [spaceId]: JSON.parse(old) as DeviceShare } : {};
  await AsyncStorage.setItem(KEY, JSON.stringify(shares));
  await AsyncStorage.removeItem(OLD_KEY);
  return shares;
}

let queue: Promise<unknown> = Promise.resolve();

/** 보내는 일과 화면의 멈추기가 겹쳐도 서로 지우지 않게 한 번에 하나씩 한다 */
function inLine<T>(work: () => Promise<T>): Promise<T> {
  const run = queue.then(work);
  queue = run.catch(() => undefined);
  return run;
}

/** @throws 2.0 의 기록을 옮기는 데 서버가 필요한데 못 읽었을 때 */
export const readDeviceShares = (): Promise<DeviceShares> => inLine(load);

/** 상태를 고친다 */
const change = (edit: (shares: DeviceShares) => void): Promise<void> => inLine(async () => {
  const shares = await load();
  edit(shares);
  await AsyncStorage.setItem(KEY, JSON.stringify(shares));
});

/**
 * 얼마나 정확히 잴까 — 100m 안팎이면 «어디쯤»으로 충분하고, GPS 를 계속 켜지 않아 배터리를 덜 쓴다.
 * 🔴 Android 에서 Google «위치 정확도»를 꺼 둔 사람은 그 설정으로는 OS 가 GPS 를 켜지 않아 위치가 영영 오지 않는다 → 그때만 GPS 로 잰다.
 */
async function wantedAccuracy(): Promise<Location.Accuracy> {
  if (Platform.OS !== 'android') return Location.Accuracy.Balanced;
  const { networkAvailable } = await Location.getProviderStatusAsync();
  return networkAvailable === false ? Location.Accuracy.High : Location.Accuracy.Balanced;
}

/**
 * 상태에 맞춰 위치 재기를 켜거나 끈다(이미 재는 중이면 설정만 새로 넣는다).
 * 시간을 정해 멈춘 상대가 있으면 재기는 둔다 — 그래야 때가 되면 저절로 이어진다.
 */
async function applyUpdates(): Promise<void> {
  const names = Object.values(await readDeviceShares()).filter((s) => s.pausedUntil !== PAUSED_BY_HAND).map((s) => s.partnerName);
  if (names.length === 0) { await stopUpdates(); return; }
  await Location.startLocationUpdatesAsync(TASK, {
    accuracy: await wantedAccuracy(),
    distanceInterval: 100,
    timeInterval: SEND_GAP_MS,
    // iOS 가 «안 움직인다»고 멈추면 앱을 다시 열 때까지 위치가 끊긴다
    pausesUpdatesAutomatically: false,
    foregroundService: {
      notificationTitle: i18next.t('couple.loc_title'),
      notificationBody: i18next.t('couple.loc_perk_only', { name: names.join(', ') }).replace('\n', ' '),
      notificationColor: CRAYON.coral,
      killServiceOnDestroy: false,
    },
  });
}

async function stopUpdates(): Promise<void> {
  if (await Location.hasStartedLocationUpdatesAsync(TASK)) await Location.stopLocationUpdatesAsync(TASK);
}

/** 잰 위치 하나를 서버로 — 멈췄거나 방금 보낸 상대는 뺀다 */
async function send(location: Location.LocationObject): Promise<void> {
  const shares = await readDeviceShares();
  if (Object.keys(shares).length === 0) { await stopUpdates(); return; }
  const due = Object.keys(shares).filter((id) => {
    const share = shares[id] as DeviceShare;
    return !isPaused(share.pausedUntil, Date.now()) && location.timestamp - share.sentAt >= SEND_GAP_MS;
  });
  if (due.length === 0) return;

  const { latitude: lat, longitude: lng, accuracy } = location.coords;
  const on = await putLocation(due, { lat, lng, at: location.timestamp }, accuracy);
  // 보내는 사이에 멈추거나 껐을 수 있다 → 그때의 상태에서 보낸 시각만 바꾼다
  await change((now) => {
    for (const id of due) {
      const share = now[id];
      if (!share) continue;
      if (!on.includes(id)) { delete now[id]; continue; } // 다른 기기에서 껐거나 연결이 끊겼다
      now[id] = { ...share, pausedUntil: isPaused(share.pausedUntil, Date.now()) ? share.pausedUntil : null, sentAt: location.timestamp };
    }
  });
  // Android 는 뒤에서 재기 설정을 새로 넣지 못한다 → 실패해도 알림의 이름만 앱을 열 때까지 옛것이다
  if (on.length < due.length) await applyUpdates().catch(() => undefined);
  const tell = on.map((id) => shares[id]).filter((s) => s && !s.digest).map((s) => s?.partnerName);
  if (tell.length > 0) await noticeSent(tell.join(', '));
}

/**
 * «위치를 보냈어요» — 보낼 때마다 알려야 하지만(위치정보법) 움직일 때마다 울리면 못 쓴다 → 알림창에만 조용히 남긴다.
 * 앱이 앞에 있을 때의 배너는 notificationService 의 핸들러가 LOCATION_NOTICE 를 보고 막는다.
 */
async function noticeSent(partnerName: string): Promise<void> {
  const title = i18next.t('couple.loc_title');
  const android = Platform.OS === 'android';
  if (android) await Notifications.setNotificationChannelAsync(QUIET_CHANNEL, { name: title, importance: Notifications.AndroidImportance.LOW });
  await Notifications.scheduleNotificationAsync({
    identifier: LOCATION_NOTICE, // 같은 이름 → 쌓이지 않고 새것으로 바뀐다(지난 것은 «보낸 내역»에)
    content: { title, body: i18next.t('couple.loc_sent_each', { name: partnerName }), interruptionLevel: 'passive' },
    trigger: android ? { channelId: QUIET_CHANNEL } : null,
  });
}

/** 위치 작업을 정의한다 — 앱이 화면 없이 깨어날 때도 있어야 하므로 index.js 가 라우터보다 먼저 부른다 */
export function defineLocationTask(): void {
  TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
    const latest = data?.locations?.at(-1);
    if (error || !latest) return;
    // 지하철처럼 끊긴 곳에서는 실패가 흔하다 → 남기지 않는다. 다음 위치가 대신한다
    await send(latest).catch(() => undefined);
  });
}

/** 지금 위치를 한 번 재서 바로 보낸다(켠 직후·다시 켠 직후) */
async function sendNow(): Promise<void> {
  await send(await Location.getCurrentPositionAsync({ accuracy: await wantedAccuracy() }));
}

/**
 * 이 휴대폰에서 그 상대에게 공유를 켠다.
 * @returns false = 위치 권한을 안 줬다(아무것도 바뀌지 않는다)
 * @throws 서버 오류
 */
export async function turnOnLocation(spaceId: string, partnerName: string, digest: boolean): Promise<boolean> {
  if (!(await Location.requestForegroundPermissionsAsync()).granted) return false;
  // iOS 만 «항상 허용»을 이어서 묻는다. 거절해도 켠다(앱을 완전히 끄면 멈출 뿐)
  if (Platform.OS === 'ios') await Location.requestBackgroundPermissionsAsync();

  await readDeviceShares(); // 2.0 기록이 남았으면 새로 켜기 전에 옮긴다(켠 뒤에는 어느 상대 것인지 섞인다)
  await startSharing(spaceId, digest);
  await change((shares) => { shares[spaceId] = { partnerName, digest, pausedUntil: null, sentAt: 0 }; });
  await applyUpdates();
  // 첫 위치를 못 재도(실내 등) 켜진 것은 그대로다 — 다음 위치가 온다
  await sendNow().catch(() => undefined);
  return true;
}

/**
 * 그 상대에게 잠시 멈춘다. 시간을 정했으면 때가 되면 저절로 이어진다. 모두 «다시 켤 때까지»면 재기도 멈춘다.
 * @param until - 끝나는 때(ms) 또는 PAUSED_BY_HAND
 */
export async function pauseLocation(spaceId: string, until: number): Promise<void> {
  await change((shares) => { const share = shares[spaceId]; if (share) shares[spaceId] = { ...share, pausedUntil: until }; });
  if (until === PAUSED_BY_HAND) await applyUpdates();
}

/** 멈춤을 풀고 지금 위치를 바로 보낸다 */
export async function resumeLocation(spaceId: string): Promise<void> {
  await change((shares) => { const share = shares[spaceId]; if (share) shares[spaceId] = { ...share, pausedUntil: null, sentAt: 0 }; });
  await applyUpdates();
  await sendNow().catch(() => undefined);
}

/** 내역을 30일마다 모아서(true) / 보낼 때마다(false) 알리게 바꾼다 — 모든 상대에게 한꺼번에 */
export async function changeDigest(digest: boolean): Promise<void> {
  await setDigest(digest);
  await change((shares) => { for (const share of Object.values(shares)) share.digest = digest; });
}

/** 그 상대에게 끈다 — 서버의 위치·내역을 지우고 이 휴대폰도 멈춘다. 서버가 실패하면 던진다(꺼졌다고 잘못 보이지 않게) */
export async function turnOffLocation(spaceId: string): Promise<void> {
  await stopSharing(spaceId);
  await change((shares) => { delete shares[spaceId]; });
  if (Platform.OS !== 'web') await applyUpdates();
}

/** 앱을 열 때 — 휴대폰을 껐다 켜서 멈췄으면 다시 잰다(Android) */
export async function restoreLocation(): Promise<void> {
  if (Object.values(await readDeviceShares()).some((s) => s.pausedUntil !== PAUSED_BY_HAND)) await applyUpdates();
}

/** 로그아웃 직전 — 이 휴대폰이 보내고 있던 상대 모두에게 끈다. 실패해도 로그아웃을 막지 않고 휴대폰은 반드시 멈춘다 */
export async function leaveLocation(): Promise<void> {
  if (Platform.OS === 'web') return;
  if (!await AsyncStorage.getItem(KEY) && !await AsyncStorage.getItem(OLD_KEY)) return;
  try {
    await Promise.all(Object.keys(await readDeviceShares()).map(stopSharing));
  } catch (error) {
    logError({ context: 'location.leave', error });
  }
  await AsyncStorage.multiRemove([KEY, OLD_KEY]);
  await stopUpdates().catch(() => undefined);
}
