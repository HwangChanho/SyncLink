/**
 * useDatePlans — 아직 볼 것이 남은 약속(109). 홈과 캘린더가 같이 쓴다.
 * 화면에 들어올 때 · 앱이 앞으로 올 때 · 약속 알림이 왔을 때 다시 읽는다. 못 읽으면 보이던 것을 그대로 둔다.
 *
 * @param spaceId - 커플 공간 id. 상대가 아직 없으면 null(아무것도 읽지 않는다)
 */
import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { sortPlans, type DatePlan } from '@/lib/datePlan';
import { recall, remember } from '@/lib/spaceCache';
import { listPlans } from '@/services/datePlanService';
import { usePlanSignalStore } from '@/stores/planSignalStore';

export function useDatePlans(spaceId: string | null): { plans: DatePlan[]; reload: () => Promise<void> } {
  const [plans, setPlans] = useState<DatePlan[]>(() => recall('plans', spaceId) ?? []);
  const signal = usePlanSignalStore((s) => s.count);
  /** 가장 최근 읽기 번호 — 답하기 전에 시작한 느린 읽기가 답한 약속을 되살리지 않게 */
  const seq = useRef(0);

  const reload = useCallback(async () => {
    if (!spaceId) return;
    const mine = ++seq.current;
    try {
      const list = sortPlans(await listPlans(spaceId));
      if (mine !== seq.current) return;
      setPlans(list);
      remember('plans', spaceId, list);
    } catch { /* 다음에 들어올 때 다시 읽는다 */ }
  }, [spaceId]);

  useFocusEffect(useCallback(() => {
    void reload();
    const sub = AppState.addEventListener('change', (next) => { if (next === 'active') void reload(); });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- signal 이 바뀌면 다시 읽는다
  }, [reload, signal]));

  return { plans, reload };
}
