/**
 * coupleStore — «내 커플»과 «로그인 전에 받은 초대 코드» 상태 한 곳(2.0).
 *
 * 탭 레이아웃(이동 규칙 useCoupleGate)·시작 화면·수락 화면이 같은 값을 본다.
 * 수락·시작 직후 화면이 store 를 바로 갱신해야, 이동 규칙이 옛 값(커플 없음·받은 초대 있음)을 보고
 * 다른 화면으로 되돌려 보내는 일이 없다(onboardingStore 와 같은 이유).
 */
import { create } from 'zustand';
import * as coupleService from '@/services/coupleService';
import { listEndedCouples, type EndedCouple } from '@/services/coupleEndService';
import { useEventStore } from '@/stores/eventStore';
import { useSubscriptionStore } from '@/stores/subscriptionStore';
import { useTodoStore } from '@/stores/todoStore';
import type { CouplePerson, CoupleSummary } from '@/services/coupleService';
import { clearPendingInvite, readPendingInvite, savePendingInvite, takeInstallInvite } from '@/lib/coupleInvite';

/** 불러오기 상태 — idle(아직 안 불러옴) · loading · ready(couple 값 확정) · error */
type LoadState = 'idle' | 'loading' | 'ready' | 'error';

interface CoupleState {
  /** 내 커플. state 가 ready 일 때만 의미가 있다(null = 아직 시작 안 함) */
  couple: CoupleSummary | null;
  /** 끊긴 지 90일이 안 된 지난 기록(최근 것부터) — couple 과 같은 때에 읽는다 */
  ended: EndedCouple[];
  state: LoadState;
  /** 로그인 전에 받은 초대 코드. undefined = 아직 기기에서 안 읽음 */
  pendingInvite: string | null | undefined;
  /** 내 초대를 수락하고 «○○님이 맞나요?»를 기다리는 사람들. 상대가 있으면 늘 비어 있다 */
  joinRequests: CouplePerson[];
  /** 기다리는 사람을 다시 읽는다(혼자인 커플일 때만 서버에 묻는다). 실패하면 옛 값을 둔다 */
  loadJoinRequests: () => Promise<void>;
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

/**
 * 커플 값이 바뀔 때 «상대 덕분에 Pro» 도 맞춘다 — 상대가 있으면 서버에 묻고, 없으면 끈다.
 * 커플을 다시 읽는 길(로그인·앱이 앞으로 옴·홈 당겨서 새로고침)과 같은 때에 움직이므로 따로 부를 곳이 없다.
 * 로그아웃 때는 _layout 이 내 구독과 함께 끈다(reset 은 앱을 켤 때도 불려, 여기서 끄면 저장본이 지워진다).
 * @param couple - 방금 확정된 커플(null = 없음)
 */
function syncPartnerPro(couple: CoupleSummary | null): void {
  const subscription = useSubscriptionStore.getState();
  if (couple?.partner) void subscription.refreshPartnerPro();
  else subscription.setPartnerPro(false);
}

/**
 * 연결이 바뀌면(끊김·새로 연결·되살림) 기기에 읽어 둔 일정·할 일을 버린다 — 상대 것이 섞여 있어 다시 읽어야 한다.
 * 처음 읽을 때(idle·loading)는 버리지 않는다: 막 읽어 온 오늘 일정이 지워졌다 다시 나타난다.
 */
function dropSharedCache(prev: CoupleState, next: CoupleSummary | null): void {
  if (prev.state !== 'ready' || prev.couple?.spaceId === next?.spaceId) return;
  useEventStore.setState({ eventsByDate: {}, fetchedDateKeys: new Set() });
  useTodoStore.setState({ todos: [] });
}

export const useCoupleStore = create<CoupleState>((set, get) => ({
  couple: null,
  ended: [],
  state: 'idle',
  pendingInvite: undefined,
  joinRequests: [],
  loadJoinRequests: async () => {
    const { couple } = get();
    if (!couple || couple.partner) { set({ joinRequests: [] }); return; }
    try {
      set({ joinRequests: await coupleService.listJoinRequests() });
    } catch {
      // 못 읽음(오프라인 등) — 옛 값을 두고 다음 때에 다시 읽는다
    }
  },
  refresh: async () => {
    // 처음 읽을 때만 loading — 못 읽은(error) 뒤 다시 읽을 때 loading 으로 돌아가면 보던 화면이 치워진다(useCoupleGate)
    set((s) => ({ state: s.state === 'idle' ? 'loading' : s.state }));
    try {
      const [couple, ended] = await Promise.all([coupleService.getMyCouple(), listEndedCouples()]);
      dropSharedCache(get(), couple);
      set({ couple, ended, state: 'ready' });
      syncPartnerPro(couple);
      void get().loadJoinRequests();
      return couple;
    } catch {
      set({ state: 'error' });
      return null;
    }
  },
  setCouple: (couple) => {
    dropSharedCache(get(), couple);
    set({ couple, state: 'ready' });
    syncPartnerPro(couple);
  },
  loadPendingInvite: async () => {
    try {
      set({ pendingInvite: (await readPendingInvite()) ?? (await takeInstallInvite()) });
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
  reset: () => set({ couple: null, ended: [], joinRequests: [], state: 'idle' }),
}));
