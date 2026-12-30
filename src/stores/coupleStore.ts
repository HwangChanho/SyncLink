/**
 * coupleStore — «내 연결들 · 지금 보고 있는 상대»와 «로그인 전에 받은 초대 코드» 상태 한 곳(2.0).
 *
 * 탭 레이아웃(이동 규칙 useCoupleGate)·시작 화면·수락 화면이 같은 값을 본다.
 * 수락·시작 직후 화면이 store 를 바로 갱신해야, 이동 규칙이 옛 값(커플 없음·받은 초대 있음)을 보고
 * 다른 화면으로 되돌려 보내는 일이 없다(onboardingStore 와 같은 이유).
 */
import { create } from 'zustand';
import * as coupleService from '@/services/coupleService';
import { listEndedCouples, type EndedCouple } from '@/services/coupleEndService';
import { useAuthStore } from '@/stores/authStore';
import { useEventStore } from '@/stores/eventStore';
import { useSubscriptionStore } from '@/stores/subscriptionStore';
import { useTodoStore } from '@/stores/todoStore';
import type { EventSummary, Todo } from '@/types';
import type { CouplePerson, CoupleSummary, MyCouples } from '@/services/coupleService';
import { clearPendingInvite, readPendingInvite, savePendingInvite, takeInstallInvite } from '@/lib/coupleInvite';
import { forgetSpaces, recall, remember } from '@/lib/spaceCache';
import { hiddenSpaces, readCurrentSpace, saveCurrentSpace, setHiddenSpaces } from '@/lib/currentCouple';

/** 불러오기 상태 — idle(아직 안 불러옴) · loading · ready(couple 값 확정) · error */
type LoadState = 'idle' | 'loading' | 'ready' | 'error';

interface CoupleState {
  /** 지금 보고 있는 연결(상대가 아무도 없으면 부르는 중인 자리). state 가 ready 일 때만 의미가 있다(null = 아직 시작 안 함) */
  couple: CoupleSummary | null;
  /** 상대가 있는 연결 전부 — 최근에 만든 것부터 */
  couples: CoupleSummary[];
  /** 새 상대를 부르는 중인 자리 */
  waiting: CoupleSummary | null;
  /**
   * 보고 있는 상대를 바꾼다. 모르는 공간이면(방금 연결됨) 다시 읽어 보고, 그래도 없으면 그대로 둔다.
   * @param spaceId - 그 상대와의 공간(알림에 실려 온 값일 수 있다)
   */
  selectCouple: (spaceId: string) => Promise<void>;
  /** 끊긴 지 90일이 안 된 지난 기록(최근 것부터) — couple 과 같은 때에 읽는다 */
  ended: EndedCouple[];
  state: LoadState;
  /** 로그인 전에 받은 초대 코드. undefined = 아직 기기에서 안 읽음 */
  pendingInvite: string | null | undefined;
  /** 내 초대를 수락하고 «○○님이 맞나요?»를 기다리는 사람들 */
  joinRequests: CouplePerson[];
  /** 기다리는 사람을 다시 읽는다(부르는 자리가 있을 때만 서버에 묻는다). 실패하면 옛 값을 둔다 */
  loadJoinRequests: () => Promise<void>;
  /** 서버에서 다시 읽는다. 실패하면 state = error(이동 규칙은 error 일 때 아무 데도 보내지 않는다) */
  refresh: () => Promise<void>;
  /** 켤 때 지난번 연결로 먼저 채운다(lib/bootSnapshot) — 이어서 refresh 가 서버 값으로 덮는다 */
  restore: (seen: Pick<CoupleState, 'couple' | 'couples' | 'waiting'>) => void;
  /** 화면이 방금 시작한 커플로 바로 바꾼다 */
  setCouple: (couple: CoupleSummary) => void;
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
 * @param linked - 상대가 하나라도 있나(누가 나눠 주는지는 서버가 안다)
 */
function syncPartnerPro(linked: boolean): void {
  const subscription = useSubscriptionStore.getState();
  if (linked) void subscription.refreshPartnerPro();
  else subscription.setPartnerPro(false);
}

/** 이 휴대폰에서 고른 상대. undefined = 아직 기기에서 안 읽음 */
let chosen: string | null | undefined;

/**
 * 읽은 연결들에서 «지금 상대»를 정한다: 고른 상대 → 보고 있던 상대 → 가장 최근 상대 → 부르는 중인 자리.
 * 고른 값이 여기 없으면(끊김·다른 계정) 조용히 다음 것으로 간다.
 */
const pickCurrent = ({ linked, waiting }: MyCouples, seen: CoupleSummary | null): CoupleSummary | null =>
  linked.find((c) => c.spaceId === chosen) ?? linked.find((c) => c.spaceId === seen?.spaceId) ?? linked[0] ?? waiting;

/** 상대마다 마지막으로 읽어 둔 일정·할 일 */
interface Agenda { eventsByDate: Record<string, EventSummary[]>; todos: Todo[] }

/**
 * 지금 상대를 바꿀 때 함께 할 일.
 *   1. 다른 상대와의 공간을 일정 읽기에서 뺀다(서로 섞이지 않게)
 *   2. 보는 연결이 바뀌었으면(끊김·새로 연결·상대 바꿈) 읽어 둔 일정·할 일을 버린다 — 다른 상대 것이 섞여 있다.
 *      처음 읽을 때는 상대가 하나면 버리지 않는다: 막 읽어 온 오늘 일정이 지워졌다 다시 나타난다.
 *      전에 보던 상대로 돌아오면 그때 것을 먼저 보인다(«읽은 날» 표시는 비워 화면이 곧바로 다시 읽는다).
 *   3. 상대가 둘 이상이면 고른 상대를 기기에 남긴다(그림 알림이 어느 그림을 위젯에 띄울지 본다)
 */
function applyCurrent(prev: CoupleState, next: CoupleSummary | null, linked: CoupleSummary[]): void {
  const before = hiddenSpaces();
  setHiddenSpaces(linked.filter((c) => c.spaceId !== next?.spaceId).map((c) => c.spaceId));
  void saveCurrentSpace(linked.length > 1 && next ? next.spaceId : null).catch(() => undefined);
  const mixed = prev.state === 'ready' ? prev.couple?.spaceId !== next?.spaceId : before !== hiddenSpaces();
  if (!mixed) return;
  // 끊긴 상대 것은 들고 있지 않는다
  if (prev.state === 'ready' && prev.couple && linked.some((c) => c.spaceId === prev.couple?.spaceId)) {
    remember<Agenda>('agenda', prev.couple.spaceId, {
      eventsByDate: useEventStore.getState().eventsByDate, todos: useTodoStore.getState().todos,
    });
  }
  const seen = recall<Agenda>('agenda', next?.spaceId);
  useEventStore.setState({ eventsByDate: seen?.eventsByDate ?? {}, fetchedDateKeys: new Set() });
  useTodoStore.setState({ todos: seen?.todos ?? [] });
}

export const useCoupleStore = create<CoupleState>((set, get) => ({
  couple: null,
  couples: [],
  waiting: null,
  ended: [],
  state: 'idle',
  pendingInvite: undefined,
  joinRequests: [],
  loadJoinRequests: async () => {
    if (!get().waiting) { set({ joinRequests: [] }); return; }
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
      if (chosen === undefined) {
        const saved = await readCurrentSpace().catch(() => null);
        chosen ??= saved; // 읽는 사이 고른 것이 있으면 그쪽이 새것
      }
      const [mine, ended] = await Promise.all([coupleService.getMyCouples(), listEndedCouples()]);
      const couple = pickCurrent(mine, get().couple);
      applyCurrent(get(), couple, mine.linked);
      set({ couple, couples: mine.linked, waiting: mine.waiting, ended, state: 'ready' });
      syncPartnerPro(mine.linked.length > 0);
      void get().loadJoinRequests();
    } catch {
      set({ state: 'error' });
    }
  },
  selectCouple: async (spaceId) => {
    const find = () => get().couples.find((c) => c.spaceId === spaceId);
    if (!find()) await get().refresh();
    const couple = find();
    if (!couple) return;
    chosen = spaceId;
    if (couple.spaceId === get().couple?.spaceId) return;
    applyCurrent(get(), couple, get().couples);
    set({ couple });
  },
  restore: ({ couple, couples, waiting }) => {
    // 다른 상대와의 일정이 첫 화면에 섞이지 않게(applyCurrent 1 과 같다)
    setHiddenSpaces(couples.filter((c) => c.spaceId !== couple?.spaceId).map((c) => c.spaceId));
    set({ couple, couples, waiting, state: 'ready' });
  },
  setCouple: (couple) => {
    const linked = couple.partner !== null;
    const couples = linked ? [couple, ...get().couples.filter((c) => c.spaceId !== couple.spaceId)] : get().couples;
    applyCurrent(get(), couple, couples);
    set({ couple, couples, waiting: linked ? get().waiting : couple, state: 'ready' });
    syncPartnerPro(linked);
  },
  loadPendingInvite: async () => {
    try {
      set({ pendingInvite: (await readPendingInvite()) ?? (await takeInstallInvite(useAuthStore.getState().isAuthenticated)) });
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
  reset: () => {
    forgetSpaces();
    setHiddenSpaces([]);
    set({ couple: null, couples: [], waiting: null, ended: [], joinRequests: [], state: 'idle' });
  },
}));
