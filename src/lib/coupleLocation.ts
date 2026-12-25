/** coupleLocation — 위치 공유의 계산만(거리·방향·핀 자리·멈춤 시각·지난 시간). 화면과 기기 코드가 함께 쓴다. */

/** 마지막으로 온 위치 */
export interface SharedPoint {
  lat: number;
  lng: number;
  /** 휴대폰이 잰 시각(ms) */
  at: number;
}

/** 이 거리(m) 안이면 «바로 옆» — 위치가 100m 쯤 어긋날 수 있어 숫자로 말하지 않는다 */
export const NEAR_M = 150;
/** 새 위치를 보내는 가장 짧은 간격(ms) — 차 안에서 몇 초마다 올리지 않게 */
export const SEND_GAP_MS = 30_000;
/** pausedUntil 이 이 값이면 «내가 다시 켤 때까지» */
export const PAUSED_BY_HAND = 0;
/** «위치를 보냈어요» 알림의 이름 — 움직이는 동안 자주 나오므로 배너·소리 없이 알림창에만 남긴다 */
export const LOCATION_NOTICE = 'couple-location';

const RAD = Math.PI / 180;

/** 두 곳 사이 거리(m) — 지구를 공으로 본 계산(하버사인) */
export function distanceMeters(a: SharedPoint, b: SharedPoint): number {
  const dLat = (b.lat - a.lat) * RAD;
  const dLng = (b.lng - a.lng) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** 거리 글 — 320m · 3.2km · 1,204km */
export function formatDistance(meters: number): string {
  const tens = Math.round(meters / 10) * 10;
  if (tens < 1000) return `${tens}m`;
  const km = meters / 1000;
  return `${km < 9.95 ? km.toFixed(1) : Math.round(km).toLocaleString('en-US')}km`;
}

/** a 에서 b 를 보는 방향(라디안, 북쪽 0 · 시계 방향) */
export function bearing(a: SharedPoint, b: SharedPoint): number {
  const dLng = (b.lng - a.lng) * RAD;
  const y = Math.sin(dLng) * Math.cos(b.lat * RAD);
  const x = Math.cos(a.lat * RAD) * Math.sin(b.lat * RAD) - Math.sin(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.cos(dLng);
  return Math.atan2(y, x);
}

/** 핀 가운데 자리(px) */
export interface PinSpot { x: number; y: number }

/**
 * 낙서 지도 위 두 핀의 자리. 지도는 그림이라 축척이 없다 — 방향(위 = 북쪽)은 실제와 같고, 멀수록 벌어진다.
 * @param me·partner - 위치. 없으면 그 핀은 null
 * @param w·h        - 지도 크기(px)
 * @param radius     - 핀 반지름(px) — 가장자리에서 잘리지 않게
 */
export function placePins(
  me: SharedPoint | null, partner: SharedPoint | null, w: number, h: number, radius: number,
): { me: PinSpot | null; partner: PinSpot | null } {
  const center = { x: w / 2, y: h / 2 };
  if (!me || !partner) return { me: me && center, partner: partner && center };
  const meters = distanceMeters(me, partner);
  const angle = meters < 1 ? Math.PI / 2 : bearing(me, partner);
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  // 그 방향으로 가운데에서 가장자리까지 갈 수 있는 길이
  const room = Math.min((w / 2 - radius - 8) / Math.max(Math.abs(sin), 1e-6), (h / 2 - radius - 8) / Math.max(Math.abs(cos), 1e-6));
  // 150m 이하 = 붙어 있음 → 100km 이상 = 끝에서 끝
  const far = Math.min(1, Math.max(0, Math.log10(Math.max(meters, 1) / NEAR_M) / Math.log10(100_000 / NEAR_M)));
  const reach = Math.max(radius * 0.85, room * (0.5 + 0.5 * far) * (meters <= NEAR_M ? 0 : 1));
  const r = Math.min(reach, room);
  return {
    me: { x: center.x - sin * r, y: center.y + cos * r },
    partner: { x: center.x + sin * r, y: center.y - cos * r },
  };
}

/** 지도에 적어도 이만큼은 보인다(도) — 위도 0.008도는 약 900m. 한 사람뿐이거나 붙어 있어도 동네 이름이 보이는 넓이 */
const MIN_SPAN = 0.008;

/**
 * 두 사람(또는 한 사람)이 다 들어오는 지도 범위.
 * @param points - 위치들(한 개 이상)
 * @returns [서, 남, 동, 북]
 */
export function mapBounds(points: SharedPoint[]): [number, number, number, number] {
  /** 최솟값·최댓값을 가운데를 지키며 MIN_SPAN 이상으로 벌린다 */
  const range = (values: number[]): [number, number] => {
    const [low, high] = [Math.min(...values), Math.max(...values)];
    const half = Math.max(high - low, MIN_SPAN) / 2;
    return [(low + high) / 2 - half, (low + high) / 2 + half];
  };
  const [west, east] = range(points.map((p) => p.lng));
  const [south, north] = range(points.map((p) => p.lat));
  return [west, south, east, north];
}

/** 멈춤이 끝나는 때 — 1시간 뒤 · 내일 아침 9시 */
export function pauseUntil(kind: 'hour' | 'today', now: Date): number {
  if (kind === 'hour') return now.getTime() + 3_600_000;
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9).getTime();
}

/** 지금 멈춰 있나 */
export function isPaused(pausedUntil: number | null, now: number): boolean {
  return pausedUntil === PAUSED_BY_HAND || (pausedUntil !== null && pausedUntil > now);
}

/** 지난 시간 — 문구 열쇠(couple.loc_*)와 숫자. 2분 안쪽은 «방금» */
export function agoText(at: number, now: number): { key: 'loc_now' | 'loc_min' | 'loc_hour' | 'loc_day'; n: number } {
  const min = Math.floor((now - at) / 60_000);
  if (min < 2) return { key: 'loc_now', n: 0 };
  if (min < 60) return { key: 'loc_min', n: min };
  if (min < 1440) return { key: 'loc_hour', n: Math.floor(min / 60) };
  return { key: 'loc_day', n: Math.floor(min / 1440) };
}
