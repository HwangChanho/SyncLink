/** 재방문 알림 — 상대가 없는 회원에게 «둘 다 답하면»을 보내지 않고, 헤어진 회원은 건드리지 않는다. */
import { reactivationKind, reactivationMessage } from '../../supabase/functions/_shared/reactivation';

const now = Date.parse('2026-12-25T09:00:00Z');
const ago = (days: number) => new Date(now - days * 86_400_000).toISOString();
const linked = { members: 2, ended: false };
const waiting = { members: 1, ended: false };
const ended = { members: 2, ended: true };

it.each([
  ['상대 있음·7일 조용함', [linked], 7, false, 'together'],
  ['상대 있음·최근에 씀', [linked], 30, true, null],
  ['상대 있음·가입 7일 전', [linked], 6, false, null],
  ['부르고 기다림·하루 지남', [waiting], 1, false, 'alone'],
  ['시작도 안 함·혼자 일정은 넣음', [], 3, true, 'alone'],
  ['막 가입함', [waiting], 0.5, false, null],
  ['혼자·89일', [], 89, false, 'alone'],
  // 끊은 지 90일이 지나면 공간이 지워져 빈 목록이 된다 → 헤어진 회원일 수 있으니 보내지 않는다
  ['혼자·90일(지워진 기록일 수 있음)', [], 90, false, null],
  ['헤어짐', [ended], 30, false, null],
  ['헤어진 뒤 새로 부르는 중', [ended, waiting], 30, false, null],
  ['헤어진 뒤 새 상대', [ended, linked], 30, false, 'together'],
] as const)('%s', (_name, spaces, days, active, expected) => {
  expect(reactivationKind(spaces, ago(days), active, now)).toBe(expected);
});

it('네 언어 문구가 있고, 모르는 언어는 한국어', () => {
  for (const kind of ['together', 'alone'] as const) {
    expect(new Set(['ko', 'en', 'ja', 'zh'].map((l) => reactivationMessage(kind, l).title)).size).toBe(4);
    expect(reactivationMessage(kind, null)).toEqual(reactivationMessage(kind, 'ko'));
    expect(reactivationMessage(kind, 'fr')).toEqual(reactivationMessage(kind, 'ko'));
  }
});
