/**
 * widgetCoupleStore — 홈 화면 위젯에 넘길 커플 자료(직접 넣은 기념일·오늘의 질문 상태)를 잠깐 담아 두는 곳.
 *
 * 왜: 이 둘은 홈·질문 탭이 이미 읽고 있다. 위젯 때문에 서버를 한 번 더 부르지 않도록,
 *     화면이 읽은 값을 여기에 놓고 useWidgetSync 가 가져간다.
 * 주의: 다른 커플의 값이 섞이지 않게 spaceId 를 함께 둔다(쓰는 쪽이 지금 커플과 같은지 본다).
 */
import { create } from 'zustand';
import type { MilestoneAnniversary } from '@/lib/coupleMilestones';
import type { CoupleQuestionState } from '@/lib/coupleQuestionDay';

interface WidgetCoupleState {
  anniversaries: { spaceId: string; list: readonly MilestoneAnniversary[] } | null;
  question: { spaceId: string; state: CoupleQuestionState } | null;
  setAnniversaries: (spaceId: string, list: readonly MilestoneAnniversary[]) => void;
  setQuestion: (spaceId: string, state: CoupleQuestionState) => void;
}

export const useWidgetCoupleStore = create<WidgetCoupleState>((set) => ({
  anniversaries: null,
  question: null,
  setAnniversaries: (spaceId, list) => set({ anniversaries: { spaceId, list } }),
  setQuestion: (spaceId, state) => set({ question: { spaceId, state } }),
}));
