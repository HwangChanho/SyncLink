/**
 * coupleStore — «내 커플»과 «로그인 전에 받은 초대 코드» 상태 한 곳(2.0).
 *
 * 탭 레이아웃(이동 규칙 useCoupleGate)·시작 화면·수락 화면이 같은 값을 본다.
 * 수락·시작 직후 화면이 store 를 바로 갱신해야, 이동 규칙이 옛 값(커플 없음·받은 초대 있음)을 보고
 * 다른 화면으로 되돌려 보내는 일이 없다(onboardingStore 와 같은 이유).
 */
import { create } from 'zustand';
import * as coupleService from '@/services/coupleService';
import type { CoupleSummary } from '@/services/coupleService';
import { clearPendingInvite, readPendingInvite, savePendingInvite } from '@/lib/coupleInvite';

/** 불러오기 상태 — idle(아직 안 불러옴) · loading · ready(couple 값 확정) · error */
type LoadState = 'idle' | 'loading' | 'ready' | 'error';

interface CoupleState {
  /** 내 커플. state 가 ready 일 때만 의미가 있다(null = 아직 시작 안 함) */
  couple: CoupleSummary | null;
  state: LoadState;
  /** 로그인 전에 받은 초대 코드. undefined = 아직 기기에서 안 읽음 */
  pendingInvite: string | null | undefined;
  /** 서버에서 다시 읽는다. 실패하면 state = error(이동 규칙은 error 일 때 아무 데도 보내지 않는다) */
  refresh: () => Promise<CoupleSummary | null>;
  /** 화면이 방금 받은 값으로 바로 바꾼다(시작·수락 직후) */
  setCouple: (couple: CoupleSummary | null) => void;
  /** 기기에 보관된 초대 코드를 읽어 둔다 */
  loadPendingInvite: () => Promise<void>;
  /** 초대 코드를 보관한다(로그인 전 수락 화면) */
  keepPendingInvite: (code: string) => Promise<void>;
  /** 보관한 초대 코드를 지운다(수락 성공·닫기·쓸 수 없는 초대) */
  dropPendingInvite: () => Promise<void>;
  /** 로그아웃 때 비운다(받은 초대 코드는 기기에 남긴다 — 다른 계정으로 로그인해 수락할 수 있다) */
  reset: () => void;
}

export const useCoupleStore = create<CoupleState>((set) => ({
  couple: null,
  state: 'idle',
  pendingInvite: undefined,
  refresh: async () => {
    set((s) => ({ state: s.state === 'ready' ? 'ready' : 'loading' }));
    try {
      const couple = await coupleService.getMyCouple();
      set({ couple, state: 'ready' });
      return couple;
    } catch {
      set({ state: 'error' });
      return null;
    }
  },
  setCouple: (couple) => set({ couple, state: 'ready' }),
  loadPendingInvite: async () => {
    try {
      set({ pendingInvite: await readPendingInvite() });
    } catch {
      set({ pendingInvite: null });
    }
  },
  keepPendingInvite: async (code) => {
    await savePendingInvite(code);
    set({ pendingInvite: await readPendingInvite() });
  },
  dropPendingInvite: async () => {
    set({ pendingInvite: null });
    await clearPendingInvite();
  },
  reset: () => set({ couple: null, state: 'idle' }),
}));
