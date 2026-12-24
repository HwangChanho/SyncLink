/**
 * myNameStore — 상대에게 보일 이름을 묻는 시트(MyNameSheet)를 어디서든 띄우고 답을 기다리게 한다.
 *
 * 쓰는 곳: 부르기(useCoupleCall)·초대 수락. 이미 정한 이름이 있으면 묻지 않고 바로 지나간다.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { logError } from '@/lib/errorLogger';
import { isAutoName } from '@/lib/myName';
import * as authService from '@/services/authService';
import { useAuthStore } from '@/stores/authStore';

/** 시트가 다 내려갈 시간 — iOS 는 시트가 닫히는 중에 공유 창·다른 시트를 못 띄운다 */
export const SHEET_CLOSE_MS = 500;

/** 이메일 앞부분과 같은 이름을 직접 정한 회원 id — 이 기기에서 다시 묻지 않는다 */
const CHOSEN_KEY = '@uriharu/my-name-chosen';

interface MyNameState {
  /** 답을 기다리는 쪽 — 있으면 시트가 떠 있다 */
  waiting: ((named: boolean) => void) | null;
  /** 이름이 필요하면 묻는다. @returns 이름이 있으면(또는 방금 정했으면) true, 그냥 닫았으면 false */
  ensure: () => Promise<boolean>;
  /** 시트가 닫혔다 */
  finish: (named: boolean) => void;
}

/** 지금 이름을 물어야 하나 */
export async function needsMyName(): Promise<boolean> {
  const user = useAuthStore.getState().user;
  if (!user || !isAutoName(user.nickname, user.email)) return false;
  return await AsyncStorage.getItem(CHOSEN_KEY).catch(() => null) !== user.id;
}

/** 내 이름 저장 — 성공하면 store 의 내 정보도 바꿔 화면에 바로 반영한다. @returns 성공 여부 */
export async function saveMyName(nickname: string): Promise<boolean> {
  try {
    const updated = await authService.updateProfile({ nickname });
    useAuthStore.getState().setUser(updated);
    // 기억하지 못하면 다음에 한 번 더 물을 뿐이다
    await AsyncStorage.setItem(CHOSEN_KEY, updated.id).catch(() => undefined);
    return true;
  } catch (error) {
    logError({ context: 'couple.my.nickname', error });
    return false;
  }
}

export const useMyNameStore = create<MyNameState>((set, get) => ({
  waiting: null,
  ensure: async () => {
    if (!await needsMyName()) return true;
    // 두 번 눌렀으면 앞의 기다림은 «안 함»으로 끝낸다
    get().waiting?.(false);
    return new Promise((resolve) => { set({ waiting: resolve }); });
  },
  finish: (named) => {
    const { waiting } = get();
    set({ waiting: null });
    if (!waiting) return;
    if (named) setTimeout(() => waiting(true), SHEET_CLOSE_MS);
    else waiting(false);
  },
}));
