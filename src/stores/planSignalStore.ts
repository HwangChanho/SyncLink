/**
 * planSignalStore — 약속 알림이 왔다는 신호. 앱을 보고 있을 때 온 요청·답이 바로 보이게
 * 알림을 받는 곳(app/_layout)이 울리고, 약속·일정 바꾸기를 읽는 훅(useAskList)이 듣는다.
 */
import { create } from 'zustand';

interface PlanSignalState {
  /** 울린 횟수 — 값은 뜻이 없고 바뀐 것만 본다 */
  count: number;
  ring: () => void;
}

export const usePlanSignalStore = create<PlanSignalState>((set) => ({
  count: 0,
  ring: () => set((s) => ({ count: s.count + 1 })),
}));
