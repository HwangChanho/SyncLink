/** 일정 바꾸기 동의(111) — 바뀐 칸만 뽑기와 «지금 → 바꿀 것» 줄 */
import type { TFunction } from 'i18next';
import { changedFields, changeLines, type EventChange } from '@/lib/eventChange';
import { withDays, withStart, type EventDraft } from '@/lib/eventDraft';

const t = ((key: string) => (key === 'time.week_days' ? ['일', '월', '화', '수', '목', '금', '토'] : key)) as unknown as TFunction;

const first = new Date(2026, 8, 3, 19);
const opened: EventDraft = {
  title: '영화', allDay: false, startAt: new Date(2026, 11, 31, 19), endAt: new Date(2026, 11, 31, 21),
  repeat: 'weekly', weekdays: null, location: '용산', memo: '', reminders: [10], onlyMe: false, color: null,
};
const change = (patch: EventChange['patch'], now: EventChange['now']): EventChange =>
  ({ id: 'c', mine: false, kind: 'edit', title: '영화', patch, now, status: 'pending', reason: null });

it('안 바뀌었거나 내 알림만 바꿨으면 null', () => {
  expect(changedFields(first, opened, opened)).toBeNull();
  expect(changedFields(first, opened, { ...opened, title: ' 영화 ', reminders: [60] })).toBeNull();
});

it('때를 바꾸면 시작·끝·하루 종일을 함께 싣고, 반복은 첫 회를 옮긴다', () => {
  expect(changedFields(first, opened, withStart(opened, new Date(2026, 11, 31, 20)))).toEqual({
    start_at: new Date(2026, 8, 3, 20).toISOString(), end_at: new Date(2026, 8, 3, 22).toISOString(), all_day: false,
  });
});

it('지운 장소는 null, 색·반복은 바뀐 것만', () => {
  expect(changedFields(first, opened, { ...opened, location: '', color: '#F2B632' })).toEqual({ location: null, color: '#F2B632' });
  expect(changedFields(first, opened, { ...opened, weekdays: [1, 4] })).toEqual({ repeat_type: 'custom_weekly', repeat_weekdays: [1, 4] });
  expect(changedFields(first, { ...opened, weekdays: [1, 4] }, { ...opened, repeat: 'none' })).toEqual({ repeat_type: 'none', repeat_weekdays: null });
});

const at = (h: number, d = 3) => new Date(2026, 8, d, h).toISOString();
const now = { title: '영화', start_at: at(19), end_at: at(21), all_day: false, repeat_type: 'weekly', location: null };

it('반복 일정에서 시각만 바뀌면 첫 회 날짜를 적지 않는다', () => {
  expect(changeLines(change({ start_at: at(20), end_at: at(22), all_day: false }, now), t, 'ko')).toEqual([{ key: 'when', from: '19:00 – 21:00', to: '20:00 – 22:00' }]);
  const [moved] = changeLines(change({ start_at: at(19, 4), end_at: at(21, 4), all_day: false }, now), t, 'ko');
  expect(moved?.to).toContain('9월 4일');
});

it('빈 값·요일·색을 말로 적는다', () => {
  expect(changeLines(change({ location: '강남', repeat_type: 'custom_weekly', repeat_weekdays: [1, 3], color: '#A78FD0' }, now), t, 'ko')).toEqual([
    { key: 'repeat', from: 'time.weekly', to: 'time.weekly 월·수' },
    { key: 'location', from: 'event.empty', to: '강남' },
    { key: 'color', from: 'event.form.color_default', to: 'event.form.color_purple' },
  ]);
});

it('지우기와 답이 온 요청은 줄이 없다', () => {
  expect(changeLines({ ...change({}, now), kind: 'delete' }, t, 'ko')).toEqual([]);
  expect(changeLines({ ...change({ title: 'x' }, null), status: 'declined' }, t, 'ko')).toEqual([]);
});

it('며칠짜리로 늘린 것도 싣는다', () => {
  const single = { ...opened, repeat: 'none' as const };
  expect(changedFields(single.startAt, single, withDays(single, 3))?.end_at).toBe(new Date(2027, 0, 2, 21).toISOString());
});
