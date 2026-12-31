/**
 * useDatePlans — 아직 볼 것이 남은 약속(109). 홈과 캘린더가 같이 쓴다. 언제 다시 읽는지는 useAskList.
 *
 * @param spaceId - 커플 공간 id. 상대가 아직 없으면 null(아무것도 읽지 않는다)
 */
import { sortPlans, type DatePlan } from '@/lib/datePlan';
import { listPlans } from '@/services/datePlanService';
import { useAskList } from './useAskList';

const read = async (spaceId: string): Promise<DatePlan[]> => sortPlans(await listPlans(spaceId));

export function useDatePlans(spaceId: string | null): { plans: DatePlan[]; reload: () => Promise<void> } {
  const { list, reload } = useAskList('plans', spaceId, read);
  return { plans: list, reload };
}
