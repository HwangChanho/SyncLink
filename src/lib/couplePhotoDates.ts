/**
 * couplePhotoDates — 커플 사진의 «그날» 날짜와 달별 묶기(2.0 사진 탭·캘린더 칸).
 *
 * 🔑 사진 날짜 = **찍은 날**(사진 정보의 DateTimeOriginal) — 캘린더 «그날 사진» 칸에 붙는다.
 *    찍은 날을 모르면(웹·스크린샷 등) 올린 날(오늘). 미래 날짜(기기 시계 오류)도 오늘로 맞춘다.
 *    서버 기본값(current_date)은 서버(UTC) 날짜라 쓰지 않고, 앱이 지역 날짜를 넘긴다.
 */
import { formatLocalDate, parseLocalDate } from './coupleDays';

/** EXIF 날짜 'YYYY:MM:DD HH:MM:SS' (날짜 부분만 본다) */
const EXIF_DATE = /^(\d{4}):(\d{2}):(\d{2})/;

/**
 * 사진 정보에서 찍은 날을 읽는다.
 *
 * @param exif  - ImagePicker 가 준 사진 정보(없을 수 있음 — 웹은 늘 없음)
 * @param today - 오늘(시험용 주입). 기본 = 지금
 * @returns 'YYYY-MM-DD'(지역 날짜). 못 읽거나 미래면 오늘
 */
export function photoTakenOn(exif: Record<string, unknown> | null | undefined, today: Date = new Date()): string {
  const todayKey = formatLocalDate(today);
  // iOS 는 최상위 DateTimeOriginal, 일부 Android 는 {Exif} 안에 둔다
  const nested = exif?.['{Exif}'] as Record<string, unknown> | undefined;
  const raw = exif?.['DateTimeOriginal'] ?? nested?.['DateTimeOriginal'] ?? exif?.['DateTime'];
  if (typeof raw !== 'string') return todayKey;
  const m = EXIF_DATE.exec(raw);
  if (!m) return todayKey;
  const key = `${m[1]}-${m[2]}-${m[3]}`;
  // 없는 날짜(0000:00:00 같은 빈 값 포함)는 버린다
  if (!parseLocalDate(key)) return todayKey;
  return key > todayKey ? todayKey : key;
}

/** 달 묶음 하나 */
export interface PhotoMonth<T> {
  /** 'YYYY-MM' */
  key: string;
  year: number;
  /** 1~12 */
  month: number;
  items: T[];
}

/**
 * 사진을 달별로 묶는다 — 최신 달이 먼저, 달 안에서는 받은 순서 그대로(서비스가 최신순으로 준다).
 *
 * @param items - takenOn('YYYY-MM-DD')을 가진 항목들
 * @returns 달 묶음 배열
 */
export function groupByMonth<T extends { takenOn: string }>(items: T[]): PhotoMonth<T>[] {
  const map = new Map<string, PhotoMonth<T>>();
  for (const item of items) {
    const key = item.takenOn.slice(0, 7);
    let group = map.get(key);
    if (!group) {
      group = { key, year: Number(key.slice(0, 4)), month: Number(key.slice(5, 7)), items: [] };
      map.set(key, group);
    }
    group.items.push(item);
  }
  return [...map.values()].sort((a, b) => (a.key < b.key ? 1 : a.key > b.key ? -1 : 0));
}

/**
 * 같은 날 사진 중 첫 장에만 날짜 표시(«12/20»)를 붙이기 위한 판정.
 *
 * @param items - 한 달 안의 항목들(표시 순서)
 * @returns 날짜를 보여 줄 항목의 위치 집합
 */
export function firstOfDayIndexes<T extends { takenOn: string }>(items: T[]): Set<number> {
  const seen = new Set<string>();
  const out = new Set<number>();
  items.forEach((item, i) => {
    if (!seen.has(item.takenOn)) {
      seen.add(item.takenOn);
      out.add(i);
    }
  });
  return out;
}
