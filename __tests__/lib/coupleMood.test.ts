/**
 * 마음 날씨 — 24시간 판정, 그리고 마음 이름이 앱·DB·알림 문구 세 곳에서 같은지.
 */
import { readFileSync } from 'fs';
import { join } from 'path';
import { currentMoods, MOODS, type CoupleMood } from '@/lib/coupleMood';

const now = new Date('2026-12-25T12:00:00Z');
const at = (hoursAgo: number) => new Date(now.getTime() - hoursAgo * 3600_000).toISOString();
const read = (path: string) => readFileSync(join(__dirname, '../..', path), 'utf8');

it('내 것과 상대 것을 가른다', () => {
  const moods: CoupleMood[] = [{ userId: 'you', mood: 'rain', at: at(1) }, { userId: 'me', mood: 'sun', at: at(2) }];
  expect(currentMoods(moods, 'me', now)).toEqual({ mine: 'sun', partner: 'rain' });
});

it('24시간이 지나면 비운다', () => {
  const moods: CoupleMood[] = [{ userId: 'you', mood: 'rain', at: at(24) }, { userId: 'me', mood: 'sun', at: at(23.9) }];
  expect(currentMoods(moods, 'me', now)).toEqual({ mine: 'sun', partner: null });
});

it('고른 적이 없으면 둘 다 비어 있다', () => {
  expect(currentMoods([], 'me', now)).toEqual({ mine: null, partner: null });
});

it('마음 이름이 DB 제약·알림 문구 네 언어와 같다', () => {
  const sql = read('supabase/migrations/100_couple_mood.sql').match(/mood in \(([^)]+)\)/)?.[1] ?? '';
  expect(sql.match(/\w+/g)).toEqual([...MOODS]);
  const push = read('supabase/functions/dispatch-notifications/index.ts').match(/const MOOD_PUSH[^=]+= \{([\s\S]*?)\n\};/)?.[1] ?? '';
  const lines = push.trim().split('\n');
  expect(lines).toHaveLength(4);
  for (const line of lines) expect([...line.matchAll(/(\w+): '/g)].map((m) => m[1])).toEqual([...MOODS]);
});
