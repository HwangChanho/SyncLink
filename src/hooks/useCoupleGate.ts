/**
 * useCoupleGate — 탭(메인 화면)에 들어오기 전 «커플 연결» 이동 규칙(2.0, 단계 C).
 *
 *   1. 받은 초대가 있음            → 수락 화면(로그인 전이면 «로그인하고 수락») — 초대로 앱을 새로 깐 사람도 여기로 이어진다
 *   2. 로그인 안 함(둘러보기)      → 그대로 탭
 *   3. 커플이 없음, 지난 기록 있음    → 지난 기록 화면(끊긴 뒤 30일 — 내보내기 · 새로 연결하기)
 *   4. 커플이 없음                 → 시작 화면(사귄 날 + 부르기)
 *   5. 커플 있음(혼자 기다림 포함)   → 그대로 탭
 * 서버를 못 읽으면(오프라인) 막지 않고 탭을 보여 준다 — 다음 앞으로 오기(foreground) 때 다시 읽는다.
 *
 * 🔴 waiting 이 되면 탭 전체가 치워지고, 다시 그려질 때 가려던 화면(위젯·링크로 연 질문 탭)을 잊어 홈으로 간다.
 *    그래서 로그인 확인 전에는 처음부터 waiting 이고, 한 번 탭이 나온 뒤에는 다시 waiting 이 되지 않게 한다.
 *
 * 앱이 다시 앞으로 올 때마다 커플을 다시 읽는다 — 초대한 쪽이 «상대가 들어왔음»을 알게 되는 길(축하 장면).
 *
 * @returns { redirect: 보낼 경로 또는 null, waiting: 아직 판단 전(빈 바탕을 보여 깜박임을 막는다) }
 */
import { useEffect } from 'react';
import { AppState } from 'react-native';
import type { Href } from 'expo-router';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';

export function useCoupleGate(): { redirect: Href | null; waiting: boolean } {
  const isAuthenticated = useAuthStore((s) => s.isAuthenticated);
  const isAuthLoading = useAuthStore((s) => s.isLoading);
  const couple = useCoupleStore((s) => s.couple);
  const hasEnded = useCoupleStore((s) => s.ended.length > 0);
  const state = useCoupleStore((s) => s.state);
  const pendingInvite = useCoupleStore((s) => s.pendingInvite);
  const refresh = useCoupleStore((s) => s.refresh);
  const loadPendingInvite = useCoupleStore((s) => s.loadPendingInvite);
  const reset = useCoupleStore((s) => s.reset);

  // 로그인 상태가 바뀔 때: 들어오면 읽고, 나가면 비운다
  useEffect(() => {
    if (!isAuthenticated) {
      reset();
      return;
    }
    void loadPendingInvite();
    void refresh();
  }, [isAuthenticated, loadPendingInvite, refresh, reset]);

  // 로그인 전에도 초대를 찾는다 — 초대로 앱을 새로 깐 사람은 첫 화면이 여기다. 로그인 확인이 끝난 뒤에만(회원에게 붙여넣기를 묻지 않게)
  useEffect(() => {
    if (!isAuthLoading && !isAuthenticated) void loadPendingInvite();
  }, [isAuthLoading, isAuthenticated, loadPendingInvite]);

  // 앱이 다시 앞으로 오면 다시 읽는다(상대가 수락했는지)
  useEffect(() => {
    if (!isAuthenticated) return undefined;
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') void refresh();
    });
    return () => sub.remove();
  }, [isAuthenticated, refresh]);

  if (isAuthLoading) return { redirect: null, waiting: true };
  if (pendingInvite) return { redirect: `/couple/accept/${pendingInvite}`, waiting: false };
  if (!isAuthenticated) return { redirect: null, waiting: false };
  if (pendingInvite === undefined) return { redirect: null, waiting: true };
  if (state === 'idle' || state === 'loading') return { redirect: null, waiting: true };
  if (state === 'ready' && !couple) return { redirect: hasEnded ? '/couple/ended' : '/couple/start', waiting: false };
  return { redirect: null, waiting: false };
}
