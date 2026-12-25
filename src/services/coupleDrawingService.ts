/**
 * coupleDrawingService — 손글씨 그림의 서버 호출만 담당한다(2.0 단계 D-2 · 표 083, 알림 092).
 *
 * 보내면 서버 트리거가 상대에게 알림을 바로 보내고, 상대 폰이 뒤에서 깨어나 위젯을 새로 그린다.
 */
import { getCurrentUserId, supabase } from '@/lib/supabase';
import type { Stroke } from '@/lib/drawing';
import { signPhotoPaths } from './couplePhotoService';
import { supa } from './space/_internals';

/** 그림 한 장 */
export interface CoupleDrawing {
  id: string;
  senderId: string;
  strokes: Stroke[];
  createdAt: string;
  /** 바탕 사진(103). 빈 종이면 null · url 은 표시 전용 서명 주소(못 만들면 null) */
  photo: { id: string; storagePath: string; url: string | null } | null;
}

/** couple_drawings 한 행 */
interface DrawingRow {
  id: string;
  sender_id: string;
  strokes: Stroke[];
  created_at: string;
  photo?: { id: string; storage_path: string } | null;
}

const COLUMNS = 'id, sender_id, strokes, created_at';
/** 낙서장은 바탕 사진까지 — 위젯은 획만 그린다 */
const COLUMNS_WITH_PHOTO = `${COLUMNS}, photo:couple_photos(id, storage_path)`;
/** 낙서장이 한 번에 읽는 수 */
const PAGE = 100;

/** 행 → 그림. urls = 사진 경로별 서명 주소 */
const toDrawing = (r: DrawingRow, urls: Map<string, string>): CoupleDrawing => ({
  id: r.id, senderId: r.sender_id, strokes: r.strokes, createdAt: r.created_at,
  photo: r.photo ? { id: r.photo.id, storagePath: r.photo.storage_path, url: urls.get(r.photo.storage_path) ?? null } : null,
});

/**
 * 낙서장 — 주고받은 그림, 최신순.
 * @param spaceId - 커플 공간 id
 * @param before  - 이 시각보다 앞의 것(다음 쪽). 생략하면 처음부터
 * @returns 최대 100장
 */
export async function listDrawings(spaceId: string, before?: string): Promise<CoupleDrawing[]> {
  let query = supa.from('couple_drawings').select(COLUMNS_WITH_PHOTO).eq('space_id', spaceId)
    .order('created_at', { ascending: false }).limit(PAGE);
  if (before) query = query.lt('created_at', before);
  const { data, error } = await query as { data: DrawingRow[] | null; error: Error | null };
  if (error) throw error;
  const rows = data ?? [];
  const urls = await signPhotoPaths([...new Set(rows.flatMap((r) => (r.photo ? [r.photo.storage_path] : [])))]);
  return rows.map((r) => toDrawing(r, urls));
}

/**
 * 상대가 나에게 보낸 가장 새 그림 — 위젯에 띄울 것.
 * @returns 없으면 null
 */
export async function latestDrawingForMe(spaceId: string): Promise<CoupleDrawing | null> {
  const me = await getCurrentUserId();
  if (!me) return null;
  const { data, error } = await supa.from('couple_drawings').select(COLUMNS).eq('space_id', spaceId).neq('sender_id', me)
    .order('created_at', { ascending: false }).limit(1) as { data: DrawingRow[] | null; error: Error | null };
  if (error) throw error;
  const row = data?.[0];
  return row ? toDrawing(row, new Map()) : null;
}

/**
 * 그림을 보낸다.
 * @param photoId - 바탕 사진(빈 종이면 null). 그리는 사이 지워진 사진이면 획만 보낸다
 * @throws 로그인 안 됨 · 서버 오류(끊긴 커플 포함)
 */
export async function sendDrawing(spaceId: string, strokes: Stroke[], photoId: string | null): Promise<void> {
  const me = await getCurrentUserId();
  if (!me) throw new Error('로그인이 필요합니다.');
  const { error } = await supa.from('couple_drawings').insert({ space_id: spaceId, sender_id: me, strokes, photo_id: photoId }) as { error: (Error & { code?: string }) | null };
  // 23503 = 가리키는 사진이 없음
  if (error?.code === '23503' && photoId) { await sendDrawing(spaceId, strokes, null); return; }
  if (error) throw error;
}

/**
 * 그리는 중인 그림을 상대 iPhone 의 실시간 현황에 더한다(Edge Function live-drawing).
 * @param phase   - draw 그리는 중 · sent 보냄 · cancel 그만둠
 * @param strokes - encodeLive 로 줄인 획 글
 * @returns 상대 화면에 보이는 중인가. false 면 받을 수 있는 기기가 없다
 * @throws 네트워크·서버 오류
 */
export async function sendLiveDrawing(spaceId: string, phase: 'draw' | 'sent' | 'cancel', strokes: string): Promise<boolean> {
  const { data, error } = await supabase.functions.invoke<{ live: boolean }>('live-drawing', {
    body: { space_id: spaceId, phase, strokes },
  });
  if (error) throw error;
  return data?.live ?? false;
}

/** 내가 보낸 그림을 지운다(상대 낙서장에서도 사라진다) */
export async function deleteDrawing(id: string): Promise<void> {
  const { error } = await supa.from('couple_drawings').delete().eq('id', id) as { error: Error | null };
  if (error) throw error;
}
