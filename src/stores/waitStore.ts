/**
 * waitStore — «잠시만요» 덮개를 켜고 끄는 곳(12-30 LEAD «등록할 때 로딩 화면이 없어서 렉 걸린 것 같다»).
 *
 * 서버를 기다리는 일을 withWait 로 감싸면 뿌리의 WaitOverlay 가 화면을 덮는다.
 * 금방 끝나는 일은 덮개가 뜨기 전에 끝난다(뜨는 시점은 WaitOverlay 가 정한다).
 */
import { create } from 'zustand';

interface WaitState {
  /** 지금 기다리는 일의 수 — 겹쳐도 마지막 하나가 끝날 때까지 덮는다 */
  count: number;
}

export const useWaitStore = create<WaitState>(() => ({ count: 0 }));

/**
 * 끝날 때까지 기다림 덮개를 켠다. 결과와 오류는 그대로 돌려준다.
 * @param work - 서버를 기다리는 일
 */
export async function withWait<T>(work: () => Promise<T>): Promise<T> {
  useWaitStore.setState((s) => ({ count: s.count + 1 }));
  try {
    return await work();
  } finally {
    useWaitStore.setState((s) => ({ count: s.count - 1 }));
  }
}
