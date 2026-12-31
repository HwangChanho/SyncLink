/**
 * useAskList — 둘이 서로 묻고 답하는 목록(약속 109 · 일정 바꾸기 111)을 읽는 공통 틀.
 * 화면에 들어올 때 · 앱이 앞으로 올 때 · 묻거나 답한 알림이 왔을 때 다시 읽는다. 못 읽으면 보이던 것을 그대로 둔다.
 *
 * @param kind    - spaceCache 의 종류 이름
 * @param spaceId - 커플 공간 id. 상대가 아직 없으면 null(아무것도 읽지 않는다)
 * @param read    - 읽고 순서까지 맞춘 목록. 화면이 다시 그려져도 같은 함수여야 한다(모듈 함수)
 */
import { useCallback, useRef, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { recall, remember } from '@/lib/spaceCache';
import { usePlanSignalStore } from '@/stores/planSignalStore';

export function useAskList<T>(kind: string, spaceId: string | null, read: (spaceId: string) => Promise<T[]>): { list: T[]; reload: () => Promise<void> } {
  const [list, setList] = useState<T[]>(() => recall<T[]>(kind, spaceId) ?? []);
  const signal = usePlanSignalStore((s) => s.count);
  /** 가장 최근 읽기 번호 — 답하기 전에 시작한 느린 읽기가 답한 것을 되살리지 않게 */
  const seq = useRef(0);

  const reload = useCallback(async () => {
    if (!spaceId) return;
    const mine = ++seq.current;
    try {
      const next = await read(spaceId);
      if (mine !== seq.current) return;
      setList(next);
      remember(kind, spaceId, next);
    } catch { /* 다음에 들어올 때 다시 읽는다 */ }
  }, [kind, spaceId, read]);

  useFocusEffect(useCallback(() => {
    void reload();
    const sub = AppState.addEventListener('change', (next) => { if (next === 'active') void reload(); });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- signal 이 바뀌면 다시 읽는다
  }, [reload, signal]));

  return { list, reload };
}
