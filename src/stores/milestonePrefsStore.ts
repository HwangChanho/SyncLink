/**
 * milestonePrefsStore — 저절로 세는 기념일(100일마다 · 매년)을 상대마다 켜고 끈 값과, 홈·위젯에 고정한 디데이.
 *
 * 이 휴대폰에만 저장한다(서버 칸이 없다) — 상대 휴대폰에는 영향을 주지 않는다. 기본은 둘 다 켬.
 * 홈 카드·캘린더·기념일 알림·위젯이 모두 이 값을 본다. 알림·위젯처럼 화면 밖에서 쓰는 곳은
 * 저장값을 다 읽은 뒤에 써야 하므로 loadAutoMilestones() 를 먼저 기다린다.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { create } from 'zustand';
import { ALL_AUTO, type AutoMilestones } from '@/lib/coupleMilestones';

const KEY = '@uriharu/auto-milestones';
const PIN_KEY = '@uriharu/dday-pin';

interface MilestonePrefsState {
  /** 공간 id → 켜고 끈 값(없으면 둘 다 켬) */
  bySpace: Record<string, AutoMilestones>;
  /** 공간 id → 고정한 디데이 열쇠(lib/coupleMilestones 의 milestoneKey) */
  pins: Record<string, string>;
}

export const useMilestonePrefsStore = create<MilestonePrefsState>(() => ({ bySpace: {}, pins: {} }));

let loading: Promise<void> | null = null;

/** 저장값을 한 번만 읽는다. 못 읽으면 기본(둘 다 켬) */
export function loadAutoMilestones(): Promise<void> {
  loading ??= Promise.all([AsyncStorage.getItem(KEY), AsyncStorage.getItem(PIN_KEY)])
    // 읽는 사이에 바꾼 값이 있으면 그쪽이 이긴다
    .then(([auto, pins]) => {
      if (auto) useMilestonePrefsStore.setState((s) => ({ bySpace: { ...JSON.parse(auto), ...s.bySpace } }));
      if (pins) useMilestonePrefsStore.setState((s) => ({ pins: { ...JSON.parse(pins), ...s.pins } }));
    })
    .catch(() => undefined);
  return loading;
}

/** 지금 값(화면 밖에서) */
export const autoMilestonesOf = (spaceId: string): AutoMilestones =>
  useMilestonePrefsStore.getState().bySpace[spaceId] ?? ALL_AUTO;

/** 지금 값(화면에서 — 바뀌면 다시 그린다) */
export function useAutoMilestones(spaceId: string | null): AutoMilestones {
  void loadAutoMilestones();
  return useMilestonePrefsStore((s) => (spaceId ? s.bySpace[spaceId] : undefined) ?? ALL_AUTO);
}

/**
 * 켜고 끈다.
 * @param spaceId - 공간 id
 * @param change  - 바꿀 것만({ days: false } 등)
 */
export async function setAutoMilestones(spaceId: string, change: Partial<AutoMilestones>): Promise<void> {
  await loadAutoMilestones();
  useMilestonePrefsStore.setState((s) => ({
    bySpace: { ...s.bySpace, [spaceId]: { ...(s.bySpace[spaceId] ?? ALL_AUTO), ...change } },
  }));
  await AsyncStorage.setItem(KEY, JSON.stringify(useMilestonePrefsStore.getState().bySpace));
}

/** 고정한 디데이 열쇠(화면 밖에서). 없으면 null */
export const pinnedOf = (spaceId: string): string | null => useMilestonePrefsStore.getState().pins[spaceId] || null;

/** 고정한 디데이 열쇠(화면에서 — 바뀌면 다시 그린다) */
export function usePinned(spaceId: string | null): string | null {
  void loadAutoMilestones();
  return useMilestonePrefsStore((s) => (spaceId ? s.pins[spaceId] : undefined) || null);
}

/**
 * 홈·위젯에 고정한다. 하나만 고정된다.
 * @param key - milestoneKey. null 이면 푼다(빈 글자로 남겨, 늦게 읽힌 옛 값이 되살아나지 않게 한다)
 */
export async function setPinned(spaceId: string, key: string | null): Promise<void> {
  await loadAutoMilestones();
  useMilestonePrefsStore.setState((s) => ({ pins: { ...s.pins, [spaceId]: key ?? '' } }));
  await AsyncStorage.setItem(PIN_KEY, JSON.stringify(useMilestonePrefsStore.getState().pins));
}
