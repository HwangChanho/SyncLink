/**
 * useBootSnapshot — 켤 때 지난번 프로필·연결로 먼저 그리고, 값이 바뀔 때마다 다시 남긴다(lib/bootSnapshot).
 * 서버에서 읽는 일은 그대로 이어진다: 프로필은 app/_layout 의 로그인 구독, 연결은 useCoupleGate 가 덮는다.
 */
import { useEffect } from 'react';
import { clearBootSnapshot, readBootSnapshot, saveBootSnapshot } from '@/lib/bootSnapshot';
import { idledOut } from '@/hooks/useIdleLogout';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';

/** 루트 레이아웃에서 한 번 부른다. */
export function useBootSnapshot(): void {
  useEffect(() => {
    if (idledOut()) return;
    void readBootSnapshot().then((seen) => {
      // 서버가 먼저 답했으면(로그인·로그아웃 어느 쪽이든) 그 값이 새것이다
      if (!seen || !useAuthStore.getState().isLoading) return;
      // 연결을 먼저 채운다 — 로그인으로 바뀌는 순간 이동 규칙이 연결을 본다
      useCoupleStore.getState().restore(seen);
      useAuthStore.getState().setUser(seen.user);
    });
  }, []);

  const user = useAuthStore((s) => s.user);
  const couple = useCoupleStore((s) => s.couple);
  const couples = useCoupleStore((s) => s.couples);
  const waiting = useCoupleStore((s) => s.waiting);
  const ready = useCoupleStore((s) => s.state === 'ready');
  useEffect(() => {
    if (!user || !ready) return;
    if (couple) void saveBootSnapshot({ user, couple, couples, waiting });
    else void clearBootSnapshot();
  }, [user, couple, couples, waiting, ready]);
}
