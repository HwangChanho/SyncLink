/**
 * 일정 화면 두 개 — 새 일정(app/event/create) · 보기/고치기(app/event/[id]).
 *
 * 폼의 값 계산은 `__tests__/lib/eventDraft.test.ts` 가 본다. 여기서는 화면이 서비스에 무엇을 넘기는지와,
 * 누가 무엇을 할 수 있는지(상대 일정은 물어보고 바꿈 · «나만 보기»는 넣은 사람만)를 지킨다.
 */
jest.mock('react-native-safe-area-context', () => {
  const { View } = require('react-native');
  return { SafeAreaView: View, useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }) };
});
jest.mock('expo-router', () => ({
  router: { canGoBack: jest.fn(() => true), back: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
}));
jest.mock('@/services/funnelService', () => ({ trackFunnel: jest.fn() }));
jest.mock('@/services/eventService', () => ({
  createEvent: jest.fn(), updateEvent: jest.fn(), deleteEvent: jest.fn(), getEventById: jest.fn(),
}));
jest.mock('@/services/eventChangeService', () => ({ askEventChange: jest.fn() }));
jest.mock('@/services/reminderService', () => ({
  REMINDER_PRESETS: [5, 10, 30, 60, 1440],
  presetLabel: (m: number) => `${m}분 전`,
  getReminders: jest.fn(),
  saveEventReminders: jest.fn(),
}));

import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';
import EventCreateScreen from '@/app/event/create';
import EventScreen from '@/app/event/[id]';
import { createEvent, deleteEvent, getEventById, updateEvent } from '@/services/eventService';
import { askEventChange } from '@/services/eventChangeService';
import { getReminders, saveEventReminders } from '@/services/reminderService';
import { trackFunnel } from '@/services/funnelService';
import type { CoupleSummary } from '@/services/coupleService';
import { useCoupleStore } from '@/stores/coupleStore';
import { useEventStore } from '@/stores/eventStore';
import type { Event } from '@/types';

const params = useLocalSearchParams as jest.Mock;
const mock = (fn: unknown) => fn as jest.Mock;

const couple = { spaceId: 'couple-1', partner: { id: 'you', nickname: '상대' } } as unknown as CoupleSummary;

/** 매주 토요일 13:30~14:30, 첫 회 2026-12-26 */
const event: Event = {
  id: 'evt-1', userId: 'me', title: '데이트', description: null, location: null,
  startAt: new Date(2026, 11, 26, 13, 30), endAt: new Date(2026, 11, 26, 14, 30), allDay: false,
  repeatType: 'weekly', repeatWeekdays: null, repeatUntil: null, categoryId: null, color: null,
  sharedSpaceIds: ['couple-1'], ownerNickname: '나', isOwn: true,
  createdAt: new Date(2026, 0, 1), updatedAt: new Date(2026, 0, 1),
} as Event;

beforeEach(() => {
  jest.clearAllMocks();
  params.mockReturnValue({});
  mock(router.canGoBack).mockReturnValue(true);
  mock(getReminders).mockResolvedValue([{ minutesBefore: 10 }]);
  mock(createEvent).mockResolvedValue(event);
  mock(updateEvent).mockResolvedValue(event);
  mock(deleteEvent).mockResolvedValue(undefined);
  mock(getEventById).mockResolvedValue(event);
  useCoupleStore.setState({ state: 'ready', couple });
});

describe('새 일정', () => {
  /** 제목을 적고 저장 */
  const save = (screen: ReturnType<typeof render>, title = '  영화  ') => {
    fireEvent.changeText(screen.getByTestId('event-title'), title);
    fireEvent.press(screen.getByTestId('event-save'));
  };

  it('들어온 것을 한 번 센다', () => {
    render(<EventCreateScreen />);
    expect(trackFunnel).toHaveBeenCalledTimes(1);
    expect(trackFunnel).toHaveBeenCalledWith('event_form_view:general');
  });

  it('쓰는 사이 상대가 바뀌어도(알림을 누름) 처음 상대에게 공유한다', async () => {
    const other = { spaceId: 'couple-2', partner: { id: 'you2', nickname: '다른 상대' } } as unknown as CoupleSummary;
    useCoupleStore.setState({ couple, couples: [couple, other] });
    const screen = render(<EventCreateScreen />);
    act(() => useCoupleStore.setState({ couple: other }));
    save(screen);
    await waitFor(() => expect(createEvent).toHaveBeenCalledWith(expect.objectContaining({ shareToSpaceIds: ['couple-1'] })));
    useCoupleStore.setState({ couples: [] });
  });

  it('처음에는 제목·날짜만 보이고, 더보기를 누르면 나머지가 나온다', () => {
    const screen = render(<EventCreateScreen />);
    expect(screen.queryByTestId('event-repeat-weekly')).toBeNull();
    fireEvent.press(screen.getByTestId('event-more'));
    for (const id of ['event-repeat-weekly', 'event-location', 'event-reminder-10', 'event-memo', 'event-only-me']) {
      expect(screen.getByTestId(id)).toBeTruthy();
    }
  });

  it('제목이 비면 저장되지 않는다', () => {
    const screen = render(<EventCreateScreen />);
    save(screen, '   ');
    expect(createEvent).not.toHaveBeenCalled();
  });

  it('커플이면 상대에게도 보이게 저장하고 알림을 건 뒤 닫는다', async () => {
    params.mockReturnValue({ date: '2026-12-26' });
    const screen = render(<EventCreateScreen />);
    save(screen);
    await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
    const input = mock(createEvent).mock.calls[0][0];
    expect(input).toMatchObject({ title: '영화', allDay: false, repeatType: 'none', shareToSpaceIds: ['couple-1'] });
    expect([input.startAt.getMonth(), input.startAt.getDate()]).toEqual([11, 26]);
    expect(saveEventReminders).toHaveBeenCalledWith(event, [10]);
  });

  it('«나만 보기»를 켜면 공유하지 않는다', async () => {
    const screen = render(<EventCreateScreen />);
    fireEvent.press(screen.getByTestId('event-more'));
    fireEvent(screen.getByTestId('event-only-me'), 'valueChange', true);
    save(screen);
    await waitFor(() => expect(createEvent).toHaveBeenCalled());
    expect(mock(createEvent).mock.calls[0][0].shareToSpaceIds).toEqual([]);
  });

  it('혼자면 공유하지 않고 «나만 보기»도 보이지 않는다', async () => {
    useCoupleStore.setState({ state: 'ready', couple: null });
    const screen = render(<EventCreateScreen />);
    fireEvent.press(screen.getByTestId('event-more'));
    expect(screen.queryByTestId('event-only-me')).toBeNull();
    save(screen);
    await waitFor(() => expect(createEvent).toHaveBeenCalled());
    expect(mock(createEvent).mock.calls[0][0].shareToSpaceIds).toEqual([]);
  });

  it('커플인지 읽지 못하면 저장하지 않고 알린다 — 상대에게 안 보이는 일정이 되기 때문', async () => {
    useCoupleStore.setState({ state: 'error', couple: null, refresh: jest.fn().mockResolvedValue(null) } as never);
    const screen = render(<EventCreateScreen />);
    save(screen);
    await screen.findByTestId('event-notice');
    expect(createEvent).not.toHaveBeenCalled();
    expect(router.back).not.toHaveBeenCalled();
  });

  it('저장에 실패하면 닫지 않고 적은 것을 남긴다', async () => {
    mock(createEvent).mockRejectedValue(new Error('x'));
    const screen = render(<EventCreateScreen />);
    save(screen, '영화');
    await screen.findByTestId('event-notice');
    expect(router.back).not.toHaveBeenCalled();
    expect(screen.getByTestId('event-title').props.value).toBe('영화');
  });

  it('돌아갈 화면이 없으면(주소로 들어옴) 캘린더로 간다', async () => {
    mock(router.canGoBack).mockReturnValue(false);
    const screen = render(<EventCreateScreen />);
    save(screen);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/(tabs)/calendar'));
  });
});

describe('일정 보기·고치기', () => {
  /** 화면을 열고 채워질 때까지 기다린다 */
  const open = async (id = 'evt-1') => {
    params.mockReturnValue({ id });
    const screen = render(<EventScreen />);
    await screen.findByTestId('event-title');
    return screen;
  };

  it('반복 회차 주소로 열면 일정 id 로 읽는다', async () => {
    const screen = await open('evt-1::2027-01-02');
    expect(getEventById).toHaveBeenCalledWith('evt-1');
    expect(screen.getByTestId('event-title').props.value).toBe('데이트');
  });

  it('회차에서 고쳐도 첫 회가 그 회차 날짜로 옮겨지지 않는다', async () => {
    const screen = await open('evt-1::2027-01-02');
    fireEvent.changeText(screen.getByTestId('event-title'), '산책');
    fireEvent.press(screen.getByTestId('event-save'));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    const [id, patch] = mock(updateEvent).mock.calls[0];
    expect(id).toBe('evt-1');
    expect(patch).toMatchObject({ title: '산책', startAt: event.startAt, endAt: event.endAt });
    expect(patch).not.toHaveProperty('shareToSpaceIds');   // 공유는 건드리지 않았다
  });

  it('상대가 넣은 일정에도 저장·삭제가 있다 — «나만 보기»만 없다', async () => {
    mock(getEventById).mockResolvedValue({ ...event, isOwn: false });
    const screen = await open();
    expect(screen.queryByTestId('event-only-me')).toBeNull();
    expect(screen.getByTestId('event-save')).toBeTruthy();
    expect(screen.getByTestId('event-delete')).toBeTruthy();
  });

  describe('상대가 넣은 일정 — 물어보고 바꾼다(12-31 LEAD)', () => {
    beforeEach(() => {
      mock(getEventById).mockResolvedValue({ ...event, isOwn: false });
      mock(askEventChange).mockReset().mockResolvedValue(undefined);
    });

    it('바뀐 칸만 묻고, 일정은 직접 고치지 않는다', async () => {
      const screen = await open('evt-1::2027-01-02');
      expect(screen.queryByTestId('event-ask-note')).toBeNull();
      fireEvent.changeText(screen.getByTestId('event-title'), '산책');
      expect(screen.getByTestId('event-ask-note')).toBeTruthy();
      fireEvent.press(screen.getByTestId('event-save'));
      await waitFor(() => expect(router.back).toHaveBeenCalled());
      expect(askEventChange).toHaveBeenCalledWith('couple-1', 'evt-1', { title: '산책' });
      expect(updateEvent).not.toHaveBeenCalled();
      expect(saveEventReminders).toHaveBeenCalled();
    });

    it('내 알림만 바꾸면 묻지 않고 바로 저장한다', async () => {
      const screen = await open();
      fireEvent.press(screen.getByTestId('event-reminder-60'));
      fireEvent.press(screen.getByTestId('event-save'));
      await waitFor(() => expect(saveEventReminders).toHaveBeenCalledWith(expect.anything(), [10, 60]));
      expect(askEventChange).not.toHaveBeenCalled();
    });

    it('지우기도 묻는다', async () => {
      const screen = await open();
      fireEvent.press(screen.getByTestId('event-delete'));
      fireEvent.press(screen.getByTestId('event-delete-confirm'));
      await waitFor(() => expect(askEventChange).toHaveBeenCalledWith('couple-1', 'evt-1', null));
      expect(deleteEvent).not.toHaveBeenCalled();
    });

    it('못 물었으면 닫지 않고 알린다', async () => {
      mock(askEventChange).mockRejectedValue(new Error('x'));
      const screen = await open();
      fireEvent.changeText(screen.getByTestId('event-title'), '산책');
      fireEvent.press(screen.getByTestId('event-save'));
      await screen.findByTestId('event-notice');
      expect(router.back).not.toHaveBeenCalled();
    });
  });

  it('커플이 같이 보지 않는 남의 일정은 볼 수만 있다', async () => {
    mock(getEventById).mockResolvedValue({ ...event, isOwn: false, sharedSpaceIds: ['old-group'] });
    const screen = await open();
    expect(screen.queryByTestId('event-save')).toBeNull();
    expect(screen.queryByTestId('event-delete')).toBeNull();
  });

  it('«나만 보기»는 커플 공간만 빼고 넣는다 — 다른 공유는 그대로', async () => {
    mock(getEventById).mockResolvedValue({ ...event, sharedSpaceIds: ['old-group', 'couple-1'] });
    const screen = await open();
    fireEvent(screen.getByTestId('event-only-me'), 'valueChange', true);
    fireEvent.press(screen.getByTestId('event-save'));
    await waitFor(() => expect(updateEvent).toHaveBeenCalled());
    expect(mock(updateEvent).mock.calls[0][1].shareToSpaceIds).toEqual(['old-group']);
  });

  it('지우기는 한 번 묻고, 지운 뒤 캘린더에서도 뺀다', async () => {
    const removeEvent = jest.fn();
    useEventStore.setState({ removeEvent });
    const screen = await open();
    fireEvent.press(screen.getByTestId('event-delete'));
    expect(deleteEvent).not.toHaveBeenCalled();
    fireEvent.press(screen.getByTestId('event-delete-confirm'));
    await waitFor(() => expect(router.back).toHaveBeenCalled());
    expect(deleteEvent).toHaveBeenCalledWith('evt-1');
    expect(removeEvent).toHaveBeenCalledWith('evt-1');
  });

  it('지워진 일정이면 못 찾았다고 알린다', async () => {
    mock(getEventById).mockRejectedValue(new Error('없음'));
    params.mockReturnValue({ id: 'evt-1' });
    const screen = render(<EventScreen />);
    await waitFor(() => expect(screen.queryByTestId('event-form')).toBeNull());
    expect(await screen.findByText('일정을 찾을 수 없어요')).toBeTruthy();
  });
});
