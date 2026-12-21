/**
 * lib/coupleDays 시험 — 커플 «함께한 날»(사귄 날 = 1일, LEAD 12-20).
 * 지역 시간 달력 날짜 기준이라 «오늘»을 고정해 넣는다.
 */
import { daysTogether, formatDay, parseLocalDate, formatLocalDate } from '@/lib/coupleDays';

describe('coupleDays', () => {
  describe('daysTogether', () => {
    it('사귄 날 당일은 1일', () => {
      expect(daysTogether('2026-12-20', new Date(2026, 11, 20, 23, 59))).toBe(1);
    });

    it('다음 날은 2일', () => {
      expect(daysTogether('2026-12-20', new Date(2026, 11, 21, 0, 1))).toBe(2);
    });

    it('100일 = 사귄 날 + 99일 (1월 1일 → 4월 10일)', () => {
      expect(daysTogether('2026-01-01', new Date(2026, 3, 10))).toBe(100);
    });

    it('시안 예시: 2026-02-11 → 2026-12-20 은 313일', () => {
      expect(daysTogether('2026-02-11', new Date(2026, 11, 20, 9))).toBe(313);
    });

    it('윤년 2월 29일을 지나도 하루씩 센다 (2028-02-28 → 2028-03-01 = 3일)', () => {
      expect(daysTogether('2028-02-28', new Date(2028, 2, 1))).toBe(3);
    });

    it('사귄 날이 미래면 null', () => {
      expect(daysTogether('2026-12-21', new Date(2026, 11, 20))).toBeNull();
    });

    it('형식이 틀리면 null', () => {
      expect(daysTogether('2026/12/20', new Date(2026, 11, 20))).toBeNull();
      expect(daysTogether('', new Date(2026, 11, 20))).toBeNull();
    });
  });

  describe('parseLocalDate', () => {
    it('지역 자정으로 읽는다(UTC 로 읽지 않는다)', () => {
      const d = parseLocalDate('2026-02-11');
      expect(d?.getFullYear()).toBe(2026);
      expect(d?.getMonth()).toBe(1);
      expect(d?.getDate()).toBe(11);
      expect(d?.getHours()).toBe(0);
    });

    it('없는 날짜(2월 30일)는 null', () => {
      expect(parseLocalDate('2026-02-30')).toBeNull();
    });
  });

  describe('formatLocalDate', () => {
    it('YYYY-MM-DD 로 되돌린다(왕복)', () => {
      expect(formatLocalDate(new Date(2026, 1, 11, 22, 30))).toBe('2026-02-11');
    });
  });

  describe('formatDay', () => {
    it('언어마다 그 나라 표기 — 영어는 달을 글자로', () => {
      expect(formatDay('2026-02-11', 'ko')).toBe('2026. 2. 11.');
      expect(formatDay('2026-02-11', 'en')).toBe('Feb 11, 2026');
      expect(formatDay('2026-02-11', 'ja')).toBe('2026/2/11');
    });

    it('형식이 틀리면 받은 글자 그대로', () => {
      expect(formatDay('??', 'ko')).toBe('??');
    });
  });
});
