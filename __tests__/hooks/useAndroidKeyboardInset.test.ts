/** useAndroidKeyboardInset — 자판이 내려가면 여백이 0 으로 돌아오는지(남으면 시트·입력바가 화면 중간에 떠 있다) */
import { Keyboard, Platform } from 'react-native';
import { act, renderHook } from '@testing-library/react-native';
import { useAndroidKeyboardInset } from '@/hooks/useAndroidKeyboardInset';

jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 24, left: 0, right: 0 }) }));

type Listener = (e: { endCoordinates: { height: number } }) => void;
let listeners: Record<string, Listener> = {};
/** OS 가 자판 이벤트를 보낸 것처럼 */
const emit = (name: string, height = 0) => act(() => { listeners[name]?.({ endCoordinates: { height } }); });

describe('useAndroidKeyboardInset', () => {
  const original = Platform.OS;
  beforeEach(() => {
    listeners = {};
    jest.spyOn(Keyboard, 'addListener').mockImplementation(((name: string, fn: Listener) => {
      listeners[name] = fn;
      return { remove: () => { delete listeners[name]; } };
    }) as unknown as typeof Keyboard.addListener);
  });
  afterEach(() => { Platform.OS = original; jest.restoreAllMocks(); });

  it('Android — 뜨면 자판 높이, 닫히면 0', () => {
    Platform.OS = 'android';
    const { result } = renderHook(() => useAndroidKeyboardInset(false));
    expect(result.current).toBe(0);
    emit('keyboardDidShow', 280);
    expect(result.current).toBe(280);
    emit('keyboardDidHide');
    expect(result.current).toBe(0);
  });

  it('화면 맨 아래까지 닿는 자리는 내비게이션 바만큼 더하고, 자판이 없으면 더하지 않는다', () => {
    Platform.OS = 'android';
    const { result } = renderHook(() => useAndroidKeyboardInset(true));
    expect(result.current).toBe(0);
    emit('keyboardDidShow', 280);
    expect(result.current).toBe(304);
  });

  it('떠나면 듣기를 멈춘다', () => {
    Platform.OS = 'android';
    renderHook(() => useAndroidKeyboardInset(false)).unmount();
    expect(listeners).toEqual({});
  });

  it('iOS 는 KeyboardAvoidingView 가 맡으므로 듣지 않는다', () => {
    Platform.OS = 'ios';
    renderHook(() => useAndroidKeyboardInset(false));
    expect(listeners).toEqual({});
  });
});
