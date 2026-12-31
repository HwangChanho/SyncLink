/**
 * 마음 날씨 두 자리 — 두 번 눌러 고르기, 지우기, 둘러보기에서는 시트 대신 로그인 안내.
 */
import { fireEvent, render, screen } from '@testing-library/react-native';
import { MoodRow } from '@/components/couple/home/MoodRow';

jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

const base = { myName: '지우', partnerName: '도윤', mine: null, partner: null, onPick: jest.fn(), onCall: jest.fn(), callLeft: 0 };
beforeEach(() => jest.clearAllMocks());

it('내 자리를 누르고 그림을 누르면 고른다', () => {
  render(<MoodRow {...base} />);
  fireEvent.press(screen.getByTestId('couple-mood-mine'));
  expect(screen.queryByTestId('couple-mood-clear')).toBeNull();
  fireEvent.press(screen.getByTestId('couple-mood-miss'));
  expect(base.onPick).toHaveBeenCalledWith('miss');
  expect(screen.queryByTestId('couple-mood-miss')).toBeNull();
});

it('이미 골랐으면 지울 수 있다', () => {
  render(<MoodRow {...base} mine="rain" />);
  fireEvent.press(screen.getByTestId('couple-mood-mine'));
  fireEvent.press(screen.getByTestId('couple-mood-clear'));
  expect(base.onPick).toHaveBeenCalledWith(null);
});

it('둘러보기에서는 시트를 열지 않는다', () => {
  const onPrompt = jest.fn();
  render(<MoodRow {...base} onPrompt={onPrompt} />);
  fireEvent.press(screen.getByTestId('couple-mood-mine'));
  expect(onPrompt).toHaveBeenCalled();
  expect(screen.queryByTestId('couple-mood-miss')).toBeNull();
});

it('«부르기»는 한 번 누르면 부르고, 남은 초가 있으면 못 누른다', () => {
  const view = render(<MoodRow {...base} />);
  fireEvent.press(screen.getByTestId('couple-call-partner'));
  expect(base.onCall).toHaveBeenCalledTimes(1);
  view.rerender(<MoodRow {...base} callLeft={42} />);
  fireEvent.press(screen.getByTestId('couple-call-partner'));
  expect(base.onCall).toHaveBeenCalledTimes(1);
  expect(screen.getByText('42')).toBeTruthy();
});
