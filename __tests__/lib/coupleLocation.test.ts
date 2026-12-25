/** 위치 공유 계산 — 거리·방향·핀 자리·멈춤·지난 시간 */
import { agoText, distanceMeters, formatDistance, isPaused, mapBounds, PAUSED_BY_HAND, pauseUntil, placePins } from '@/lib/coupleLocation';

const at = (lat: number, lng: number) => ({ lat, lng, at: 0 });
const SEOUL = at(37.5665, 126.978);
const BUSAN = at(35.1796, 129.0756);

it('거리 — 서울·부산 시청 사이 약 325km, 같은 자리 0', () => {
  expect(distanceMeters(SEOUL, BUSAN) / 1000).toBeCloseTo(325, -1);
  expect(distanceMeters(SEOUL, SEOUL)).toBe(0);
});

it('거리 글', () => {
  expect([180, 994, 996, 3240, 9940, 9960, 325_000, 1_204_000].map(formatDistance))
    .toEqual(['180m', '990m', '1.0km', '3.2km', '9.9km', '10km', '325km', '1,204km']);
});

describe('핀 자리', () => {
  const [W, H, R] = [360, 300, 36];
  const inside = (p: { x: number; y: number } | null) => p !== null && p.x >= R && p.x <= W - R && p.y >= R && p.y <= H - R;

  it('방향은 실제와 같다 — 부산은 서울의 오른쪽 아래', () => {
    const { me, partner } = placePins(SEOUL, BUSAN, W, H, R);
    expect(partner!.x).toBeGreaterThan(me!.x);
    expect(partner!.y).toBeGreaterThan(me!.y);
  });

  it('어느 방향·거리·크기에서도 잘리지 않고, 멀수록 벌어진다', () => {
    for (const [w, h, r] of [[360, 300, 36], [342, 132, 24], [1200, 500, 36]] as const) {
      for (let deg = 0; deg < 360; deg += 15) {
        const to = (km: number) => at(37.5 + (km / 111) * Math.cos(deg * Math.PI / 180), 127 + (km / 88) * Math.sin(deg * Math.PI / 180));
        let before = 0;
        for (const km of [0, 0.05, 0.3, 3, 40, 300]) {
          const { me, partner } = placePins(at(37.5, 127), to(km), w, h, r);
          for (const p of [me!, partner!]) {
            expect(p.x).toBeGreaterThanOrEqual(r); expect(p.x).toBeLessThanOrEqual(w - r);
            expect(p.y).toBeGreaterThanOrEqual(r); expect(p.y).toBeLessThanOrEqual(h - r);
          }
          const gap = Math.hypot(me!.x - partner!.x, me!.y - partner!.y);
          expect(gap).toBeGreaterThanOrEqual(before - 0.5);
          before = gap;
        }
      }
    }
  });

  it('한 명만 켰으면 가운데, 아무도 없으면 비움', () => {
    expect(placePins(null, SEOUL, W, H, R)).toEqual({ me: null, partner: { x: 180, y: 150 } });
    expect(inside(placePins(SEOUL, null, W, H, R).me)).toBe(true);
    expect(placePins(null, null, W, H, R)).toEqual({ me: null, partner: null });
  });
});

it('멈춤 — 1시간·내일 아침 9시(월말도)·다시 켤 때까지', () => {
  const now = new Date(2026, 11, 31, 22, 10);
  expect(pauseUntil('hour', now)).toBe(new Date(2026, 11, 31, 23, 10).getTime());
  expect(pauseUntil('today', now)).toBe(new Date(2027, 0, 1, 9).getTime());
  expect(isPaused(null, 1)).toBe(false);
  expect(isPaused(PAUSED_BY_HAND, 1)).toBe(true);
  expect([isPaused(100, 99), isPaused(100, 100)]).toEqual([true, false]);
});

it('지난 시간', () => {
  const m = 60_000;
  expect([0, 1.9 * m, 2 * m, 59 * m, 60 * m, 1439 * m, 1440 * m].map((ms) => agoText(0, ms)))
    .toEqual([['loc_now', 0], ['loc_now', 0], ['loc_min', 2], ['loc_min', 59], ['loc_hour', 1], ['loc_hour', 23], ['loc_day', 1]]
      .map(([key, n]) => ({ key, n })));
});

describe('mapBounds — 두 사람이 다 들어오는 지도 범위', () => {
  const at = (lat: number, lng: number) => ({ lat, lng, at: 0 });

  it('떨어진 두 사람은 두 점이 네 모서리가 된다', () => {
    const bounds = mapBounds([at(37.5, 127), at(35.1, 129.1)]);
    [127, 35.1, 129.1, 37.5].forEach((edge, i) => expect(bounds[i]).toBeCloseTo(edge));
  });

  it('한 사람뿐이거나 붙어 있으면 그 사람을 가운데 두고 동네 넓이로 벌린다', () => {
    for (const points of [[at(37.5, 127)], [at(37.5, 127), at(37.5, 127)]]) {
      const [west, south, east, north] = mapBounds(points);
      expect(east - west).toBeCloseTo(0.008);
      expect(north - south).toBeCloseTo(0.008);
      expect((west + east) / 2).toBeCloseTo(127);
      expect((south + north) / 2).toBeCloseTo(37.5);
    }
  });
});
