/**
 * lib/couplePhotoDates 시험 — 사진 «그날»(찍은 날 → 없으면 오늘)과 달별 묶기.
 */
import { firstOfDayIndexes, groupByMonth, photoTakenOn } from '@/lib/couplePhotoDates';

describe('photoTakenOn', () => {
  const today = new Date(2026, 11, 21, 15); // 2026-12-21(지역)

  it('iOS 최상위 DateTimeOriginal', () => {
    expect(photoTakenOn({ DateTimeOriginal: '2026:12:14 18:22:01' }, today)).toBe('2026-12-14');
  });

  it('Android {Exif} 안의 DateTimeOriginal', () => {
    expect(photoTakenOn({ '{Exif}': { DateTimeOriginal: '2025:02:11 09:00:00' } }, today)).toBe('2025-02-11');
  });

  it('DateTimeOriginal 이 없으면 DateTime', () => {
    expect(photoTakenOn({ DateTime: '2026:01:05 10:00:00' }, today)).toBe('2026-01-05');
  });

  it('사진 정보가 없으면(웹) 오늘', () => {
    expect(photoTakenOn(undefined, today)).toBe('2026-12-21');
    expect(photoTakenOn(null, today)).toBe('2026-12-21');
  });

  it('빈 값(0000:00:00)·깨진 값이면 오늘', () => {
    expect(photoTakenOn({ DateTimeOriginal: '0000:00:00 00:00:00' }, today)).toBe('2026-12-21');
    expect(photoTakenOn({ DateTimeOriginal: 'yesterday' }, today)).toBe('2026-12-21');
    expect(photoTakenOn({ DateTimeOriginal: 20261214 }, today)).toBe('2026-12-21');
  });

  it('미래 날짜(시계 오류)는 오늘로', () => {
    expect(photoTakenOn({ DateTimeOriginal: '2027:01:01 00:00:00' }, today)).toBe('2026-12-21');
  });
});

describe('groupByMonth', () => {
  it('최신 달이 먼저, 달 안 순서는 그대로', () => {
    const items = [
      { id: 'a', takenOn: '2026-12-20' },
      { id: 'b', takenOn: '2026-11-03' },
      { id: 'c', takenOn: '2026-12-14' },
      { id: 'd', takenOn: '2025-12-31' },
    ];
    const groups = groupByMonth(items);
    expect(groups.map((g) => g.key)).toEqual(['2026-12', '2026-11', '2025-12']);
    expect(groups[0]?.items.map((i) => i.id)).toEqual(['a', 'c']);
    expect(groups[0]?.month).toBe(12);
    expect(groups[2]?.year).toBe(2025);
  });

  it('빈 배열은 빈 묶음', () => {
    expect(groupByMonth([])).toEqual([]);
  });
});

describe('firstOfDayIndexes', () => {
  it('같은 날 첫 장에만 날짜', () => {
    const items = [{ takenOn: '2026-12-20' }, { takenOn: '2026-12-20' }, { takenOn: '2026-12-14' }];
    expect([...firstOfDayIndexes(items)]).toEqual([0, 2]);
  });
});
