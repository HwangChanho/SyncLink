/**
 * DateTimeModal(Android) — OS 창이 하나씩, 한 번만 열리는지.
 * 예전에는 날짜·시간 창이 함께 뜨고 화면이 다시 그려질 때마다 또 열렸다(2.0 에서 고침).
 */
const mockOpen = jest.fn();
const mockDismiss = jest.fn((_mode: unknown) => Promise.resolve(true));
jest.mock('@react-native-community/datetimepicker', () => ({
  __esModule: true,
  default: () => null,
  DateTimePickerAndroid: { open: (p: unknown) => mockOpen(p), dismiss: (m: unknown) => mockDismiss(m) },
}));

import React from 'react';
import { Keyboard } from 'react-native';
import { render } from '@testing-library/react-native';
import { DateTimeModal } from '@/components/common/DateTimeModal.android';

type Opened = { mode: string; onChange: (e: { type: string }, d?: Date) => void };
/** n 번째로 연 창 */
const opened = (n: number) => mockOpen.mock.calls[n]![0] as Opened;

describe('DateTimeModal(Android)', () => {
  const initial = new Date(2026, 11, 21, 20, 0);
  const onCancel = jest.fn();
  const onConfirm = jest.fn();
  const show = (extra: object = {}) => (
    // 부모가 다시 그릴 때마다 함수가 새로 생기는 실제 쓰임을 흉내 낸다
    <DateTimeModal visible initialValue={initial} onCancel={() => onCancel()} onConfirm={(d) => onConfirm(d)} {...extra} />
  );
  beforeEach(() => jest.clearAllMocks());

  it('처음엔 날짜 창 하나만 열고, 다시 그려도 또 열지 않는다', () => {
    const view = render(show());
    view.rerender(show());
    view.rerender(show());
    expect(mockOpen).toHaveBeenCalledTimes(1);
    expect(opened(0).mode).toBe('date');
  });

  it('열 때 자판을 내린다(시간 창이 가려지지 않게)', () => {
    const dismiss = jest.spyOn(Keyboard, 'dismiss');
    render(show());
    expect(dismiss).toHaveBeenCalledTimes(1);
    dismiss.mockRestore();
  });

  it('날짜를 고르면 시간 창이 이어지고, 둘을 합쳐 한 번 알린다', () => {
    render(show());
    opened(0).onChange({ type: 'set' }, new Date(2026, 11, 26, 0, 0));
    expect(opened(1).mode).toBe('time');
    expect(onConfirm).not.toHaveBeenCalled();
    opened(1).onChange({ type: 'set' }, new Date(2000, 0, 1, 18, 45));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith(new Date(2026, 11, 26, 18, 45));
  });

  it('하루 종일이면 날짜만 묻는다', () => {
    render(show({ allDay: true }));
    opened(0).onChange({ type: 'set' }, new Date(2026, 11, 26, 0, 0));
    expect(mockOpen).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith(new Date(2026, 11, 26, 20, 0));
  });

  it('어느 창에서든 취소면 아무것도 바꾸지 않는다', () => {
    render(show());
    opened(0).onChange({ type: 'dismissed' }, initial);
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(mockOpen).toHaveBeenCalledTimes(1);
    render(show());
    opened(1).onChange({ type: 'set' }, new Date(2026, 11, 26));
    opened(2).onChange({ type: 'dismissed' }, initial);
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('가장 이른 때보다 앞을 고르면 그때로 맞춘다', () => {
    const minimumDate = new Date(2026, 11, 21, 19, 0);
    render(show({ minimumDate }));
    opened(0).onChange({ type: 'set' }, new Date(2026, 11, 21));
    opened(1).onChange({ type: 'set' }, new Date(2000, 0, 1, 9, 0));
    expect(onConfirm).toHaveBeenCalledWith(minimumDate);
  });
});
