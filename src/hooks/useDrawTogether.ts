/**
 * useDrawTogether — 상대도 그리기 화면에 있으면 서로의 획을 긋는 대로 보여 준다(103).
 *
 * 상대가 없으면 아무것도 보내지 않는다. 통로가 안 열려도 혼자 그리기·보내기는 그대로 된다.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import type { Stroke } from '@/lib/drawing';
import { EMPTY_THEIRS, hear, laterPhoto, tellChange, type RoomPhoto, type Theirs } from '@/lib/drawRoom';
import { openDrawRoom, type DrawRoom } from '@/services/coupleDrawRoomService';

/** 긋는 점을 보내는 간격(ms) — 눈에는 이어져 보이고, 서버가 세는 초당 말 수는 넉넉히 아래 */
const LIVE_EVERY = 80;

export interface DrawTogether {
  /** 상대가 지금 같은 종이에 있다 */
  together: boolean;
  theirs: Theirs;
  /** 바탕 사진 id. null = 빈 종이 */
  photoId: string | null;
  setPhotoId: (id: string | null) => void;
  /** 긋는 중인 내 획(손가락이 움직일 때마다). null = 버림 */
  tellLive: (stroke: Stroke | null) => void;
  /** 둘의 그림을 보냈다고 알린다 */
  tellSent: () => void;
  /** 내 그림을 지우고 나간다 — 상대 종이에서도 내 획을 걷는다 */
  tellLeft: () => void;
}

/**
 * @param spaceId      - 커플 공간
 * @param me           - 내 id
 * @param mine         - 다 그은 내 획들. 바뀌면 상대에게 저절로 간다
 * @param firstPhotoId - 처음 바탕(사진 그림에 답장할 때)
 * @param onSent       - 상대가 둘의 그림을 보냈다
 */
export function useDrawTogether(
  spaceId: string, me: string, mine: Stroke[], firstPhotoId: string | null, onSent: () => void,
): DrawTogether {
  const [together, setTogether] = useState(false);
  const [theirs, setTheirs] = useState<Theirs>(EMPTY_THEIRS);
  const [photo, setPhoto] = useState<RoomPhoto>({ id: firstPhotoId, rev: firstPhotoId ? 1 : 0 });

  const room = useRef<DrawRoom | null>(null);
  // 통로는 한 번만 열고, 그 안에서는 늘 지금 값을 읽는다
  const now = useRef({ mine, photo, theirs, together, onSent });
  now.current.mine = mine;
  now.current.onSent = onSent;
  /** 이번 획에서 이미 보낸 값의 수 · 아직 안 보낸 획 · 다음 보내기 예약 */
  const sent = useRef(0);
  const pending = useRef<Stroke | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const changePhoto = useCallback((next: RoomPhoto) => {
    now.current.photo = next;
    setPhoto(next);
  }, []);

  /** 이번 획의 보내기를 처음으로 */
  const resetLive = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    pending.current = null;
    sent.current = 0;
  }, []);

  // 화면이 앞에 있는 동안만 연다 — 다른 화면에 덮였다가 돌아오면 다시 열고, 그때 서로 전부 맞춘다
  useFocusEffect(useCallback(() => {
    const opened = openDrawRoom(spaceId, me, {
      here: (here) => {
        now.current.together = here;
        setTogether(here);
        if (!here) return;
        // 방금 온 상대는 지금까지의 그림을 모른다
        sent.current = 0;
        opened.say({ k: 'sync', s: now.current.mine, photo: now.current.photo });
      },
      message: (m) => {
        if (m.k === 'sent') { now.current.onSent(); return; }
        if (m.k === 'ask') {
          opened.say({ k: 'sync', s: now.current.mine, photo: now.current.photo });
          return;
        }
        if (m.k === 'photo' || m.k === 'sync') changePhoto(laterPhoto(now.current.photo, m.photo));
        const next = hear(now.current.theirs, m);
        if (!next) { opened.say({ k: 'ask' }); return; }
        now.current.theirs = next;
        setTheirs(next);
      },
    });
    room.current = opened;
    return () => {
      resetLive();
      opened.close();
      now.current.together = false;
      setTogether(false);
    };
  }, [spaceId, me, changePhoto, resetLive]));

  // 내 획이 바뀜 — 긋기를 마침 · 지우기 · 되돌리기
  const before = useRef(mine);
  useEffect(() => {
    if (before.current === mine) return;
    const message = tellChange(before.current, mine, now.current.photo);
    before.current = mine;
    resetLive();
    if (now.current.together) room.current?.say(message);
  }, [mine, resetLive]);

  const tellLive = useCallback((stroke: Stroke | null) => {
    if (!now.current.together) return;
    if (!stroke) {
      resetLive();
      room.current?.say({ k: 'drop' });
      return;
    }
    pending.current = stroke;
    if (timer.current) return;
    /** 새로 생긴 점만 보낸다 */
    const flush = () => {
      timer.current = null;
      const s = pending.current;
      if (!s || s.p.length <= sent.current) return;
      room.current?.say({ k: 'live', c: s.c, w: s.w, o: sent.current, p: s.p.slice(sent.current).map(Math.round) });
      sent.current = s.p.length;
      timer.current = setTimeout(flush, LIVE_EVERY);
    };
    flush();
  }, [resetLive]);

  return {
    together,
    theirs,
    photoId: photo.id,
    setPhotoId: useCallback((id: string | null) => {
      const next = { id, rev: now.current.photo.rev + 1 };
      changePhoto(next);
      if (now.current.together) room.current?.say({ k: 'photo', photo: next });
    }, [changePhoto]),
    tellLive,
    tellLeft: useCallback(() => {
      if (now.current.together) room.current?.say({ k: 'sync', s: [], photo: now.current.photo });
    }, []),
    tellSent: useCallback(() => { if (now.current.together) room.current?.say({ k: 'sent' }); }, []),
  };
}
