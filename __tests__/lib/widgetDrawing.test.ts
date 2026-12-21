/** 그림 위젯 — iOS Swift 와 값이 같은지, 조용한 푸시에서 값을 바르게 꺼내는지 */
import { readFileSync } from 'fs';
import { DRAW_COLORS, DRAW_WIDTHS, LOCK_BAND, SAMPLE_DRAWING } from '@/lib/drawing';
import { drawingTime, WIDGET_DRAWING_KEY } from '@/lib/widgetDrawing';
import { DRAW_URI } from '@/widgets/shared/theme';

jest.mock('expo-notifications', () => ({}));
jest.mock('expo-task-manager', () => ({}));
jest.mock('@/lib/errorLogger', () => ({ logError: jest.fn() }));
// eslint-disable-next-line import/first
import { readDrawingPush } from '@/lib/drawingPushTask';

const swift = (file: string) => readFileSync(`targets/widget/${file}`, 'utf8');

describe('iOS 위젯(Swift)과 같은 값', () => {
  const shared = swift('DrawingShared.swift');

  it('색 다섯 개가 같은 순서다', () => {
    const named: Record<string, string> = {};
    for (const [, name, hex] of swift('SyncLinkWidget.swift').matchAll(/static let (\w+)\s*= Color\(hex: "(#\w{6})"\)/g)) named[name!] = hex!;
    const list = shared.match(/static let colors: \[Color\] = \[(.*)\]/)![1]!.split(/,\s*/)
      .map((v) => (v.startsWith('.') ? named[v.slice(1)] : v.match(/#\w{6}/)![0]));
    expect(list).toEqual([...DRAW_COLORS]);
  });

  it('굵기·잠금 화면 띠·본보기 그림이 같다', () => {
    expect(shared).toContain(`static let widths: [CGFloat] = [${DRAW_WIDTHS.join(', ')}]`);
    expect(shared).toContain(`lockBand = (y: CGFloat(${LOCK_BAND.y}), h: CGFloat(${LOCK_BAND.h}))`);
    const sample = [...shared.matchAll(/DrawStroke\(c: (\d), w: (\d), p: \[([^\]]+)\]\)/g)]
      .map(([, c, w, p]) => ({ c: Number(c), w: Number(w), p: p!.split(', ').map(Number) }));
    expect(sample).toEqual(SAMPLE_DRAWING);
  });

  it('저장 열쇠와 여는 주소가 같다', () => {
    expect(swift('SyncLinkWidget.swift')).toContain(`"${WIDGET_DRAWING_KEY}"`);
    expect(swift('SyncLinkWidget.swift')).toContain(`"${DRAW_URI}"`);
  });
});

describe('readDrawingPush', () => {
  const push = { type: 'couple_drawing', spaceId: 's1', name: '지우' };

  it('JSON 글로 와도, 객체로 와도 꺼낸다', () => {
    expect(readDrawingPush({ notification: null, data: { dataString: JSON.stringify(push) } })).toEqual(push);
    expect(readDrawingPush({ data: { body: push } })).toEqual(push);
    expect(readDrawingPush({ data: { body: JSON.stringify(push), dataString: '깨진 글' } })).toEqual(push);
  });

  it('다른 푸시·알림 누름·빈 값은 무시한다', () => {
    expect(readDrawingPush({ data: { dataString: '{"type":"couple_nudge","spaceId":"s1"}' } })).toBeNull();
    expect(readDrawingPush({ actionIdentifier: 'x', notification: {} })).toBeNull();
    expect(readDrawingPush(undefined)).toBeNull();
  });
});

it('오늘 그림은 시각, 지난 그림은 날짜', () => {
  const at = new Date(2026, 11, 20, 9, 5).toISOString();
  expect(drawingTime(at, new Date(2026, 11, 20, 23, 0))).toBe('09:05');
  expect(drawingTime(at, new Date(2026, 11, 21, 0, 1))).toBe('12/20');
});
