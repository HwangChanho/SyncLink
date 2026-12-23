/**
 * couplePhotoService — 커플 사진(2.0 사진 탭·홈 카드)의 서버 호출만 담당한다.
 *
 *   - 파일 = 비공개 버킷 couple-media 의 `<space>/photos/<id>.jpg`(083 — 커플 구성원만 읽기, 올린 사람만 지우기)
 *   - 기록 = couple_photos(찍은 날 taken_on · 경로 · 올린 사람)
 *   - 보기 = 서명 URL(1시간). 돌려준 url 은 «표시 전용» — DB 에 다시 저장하지 말 것.
 * 크기: 긴 변 2048px·JPEG 0.82 로 줄여 올린다(무료·Pro 같음).
 * 장수: 무료 커플은 둘이 합쳐 100장(LEAD 12-21) — DB 트리거(087)가 막고, 여기서는 그 오류를 알아본다.
 */
import * as Crypto from 'expo-crypto';
import { manipulateAsync, SaveFormat, type Action } from 'expo-image-manipulator';
import { supabase, getCurrentUserId } from '@/lib/supabase';
import { photoTakenOn } from '@/lib/couplePhotoDates';
import { supa } from './space/_internals';

/** 비공개 버킷 */
const BUCKET = 'couple-media';
/** 서명 URL 유효 시간(초) — 다른 비공개 사진과 같은 1시간 */
const SIGNED_URL_TTL = 60 * 60;
/** 올릴 때 긴 변 최대(px) */
const MAX_EDGE = 2048;
/** 무료 커플이 둘이 합쳐 둘 수 있는 사진 수 — DB 트리거 enforce_couple_photo_limit(087)와 같은 값 */
export const COUPLE_PHOTO_FREE_LIMIT = 100;

/**
 * 올리기 실패가 «무료 100장이 참» 때문인지.
 * @param error - uploadPhoto 가 던진 값(087 트리거는 메시지를 couple_photo_limit 으로 준다)
 */
export function isPhotoLimitError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { message?: unknown }).message === 'couple_photo_limit';
}

/** 사진 한 장 */
export interface CouplePhoto {
  id: string;
  spaceId: string;
  uploadedBy: string;
  /** 찍은 날 'YYYY-MM-DD'(모르면 올린 날) */
  takenOn: string;
  /** 버킷 안 경로 — 이미지 캐시 열쇠로도 쓴다(서명 URL 은 매번 바뀐다) */
  storagePath: string;
  createdAt: string;
  /** 표시용 서명 URL(1시간) — 서명 실패면 null */
  url: string | null;
}

/** 고른 사진(ImagePicker asset 에서 쓰는 칸만) */
export interface PickedPhoto {
  uri: string;
  width?: number;
  height?: number;
  exif?: Record<string, unknown> | null;
}

/** couple_photos 한 행 */
interface PhotoRow {
  id: string;
  space_id: string;
  uploaded_by: string;
  taken_on: string;
  storage_path: string;
  created_at: string;
}

/**
 * 로그인한 사용자 id. 없으면 오류.
 * @returns 사용자 id
 */
async function requireUserId(): Promise<string> {
  const userId = await getCurrentUserId();
  if (!userId) throw new Error('로그인이 필요합니다.');
  return userId;
}

/**
 * 경로들을 서명 URL 로 한 번에 바꾼다(요청 1회).
 * @param paths - 버킷 안 경로들
 * @returns 경로 → URL. 실패한 경로는 빠진다(화면은 빈 칸으로 보인다)
 */
export async function signPhotoPaths(paths: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (paths.length === 0) return out;
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, SIGNED_URL_TTL);
  if (error || !data) return out;
  for (const item of data) {
    if (item.path && item.signedUrl) out.set(item.path, item.signedUrl);
  }
  return out;
}

/** 행들 → 서명 URL 을 붙인 사진들 */
async function toPhotos(rows: PhotoRow[]): Promise<CouplePhoto[]> {
  const urls = await signPhotoPaths(rows.map((r) => r.storage_path));
  return rows.map((r) => ({
    id: r.id,
    spaceId: r.space_id,
    uploadedBy: r.uploaded_by,
    takenOn: r.taken_on,
    storagePath: r.storage_path,
    createdAt: r.created_at,
    url: urls.get(r.storage_path) ?? null,
  }));
}

/**
 * 커플 사진 — 찍은 날 최신순(같은 날은 나중에 올린 것 먼저).
 *
 * @param spaceId - 커플 공간 id
 * @param limit   - 최대 장수(홈 카드 = 2). 생략하면 서버 기본 상한(1000행)까지
 * @returns 사진들
 */
export async function listPhotos(spaceId: string, limit?: number): Promise<CouplePhoto[]> {
  await requireUserId();
  let query = supa
    .from('couple_photos').select('id, space_id, uploaded_by, taken_on, storage_path, created_at')
    .eq('space_id', spaceId)
    .order('taken_on', { ascending: false })
    .order('created_at', { ascending: false });
  if (limit != null) query = query.limit(limit);
  const { data, error } = await query as { data: PhotoRow[] | null; error: Error | null };
  if (error) throw error;
  return toPhotos(data ?? []);
}

/**
 * 캘린더 칸 사진 — 기간 안에서 날마다 한 장(그날 처음 올린 것). 서명 URL 은 고른 장에만 만든다.
 *
 * @param spaceId - 커플 공간 id
 * @param from    - 시작 'YYYY-MM-DD'(포함)
 * @param to      - 끝 'YYYY-MM-DD'(포함)
 * @returns 날마다 한 장(찍은 날 오래된 순)
 */
export async function listDayCovers(spaceId: string, from: string, to: string): Promise<CouplePhoto[]> {
  await requireUserId();
  const { data, error } = await supa
    .from('couple_photos').select('id, space_id, uploaded_by, taken_on, storage_path, created_at')
    .eq('space_id', spaceId)
    .gte('taken_on', from)
    .lte('taken_on', to)
    .order('taken_on', { ascending: true })
    .order('created_at', { ascending: true }) as { data: PhotoRow[] | null; error: Error | null };
  if (error) throw error;
  // 날마다 첫 행만 남긴다(정렬이 날짜·올린 순이라 처음 본 것이 그날 첫 장)
  const seen = new Set<string>();
  const firsts = (data ?? []).filter((r) => (seen.has(r.taken_on) ? false : (seen.add(r.taken_on), true)));
  return toPhotos(firsts);
}

/**
 * 사진 올리기 — 줄이기 → 파일 올리기 → 기록. 기록이 실패하면 올린 파일을 지운다(고아 파일 방지).
 *
 * @param spaceId - 커플 공간 id
 * @param picked  - 고른 사진
 * @returns 올린 사진(서명 URL 포함)
 */
export async function uploadPhoto(spaceId: string, picked: PickedPhoto): Promise<CouplePhoto> {
  const userId = await requireUserId();
  const takenOn = photoTakenOn(picked.exif);

  // 1) 긴 변이 MAX_EDGE 를 넘을 때만 줄인다(작은 사진은 압축만). 결과는 늘 file:// 라
  //    iOS ph:// 주소를 바로 fetch 해 0바이트로 올라가던 문제(마이 화면 아바타 전례)를 피한다.
  const w = picked.width ?? 0;
  const h = picked.height ?? 0;
  const actions: Action[] = Math.max(w, h) > MAX_EDGE
    ? [{ resize: w >= h ? { width: MAX_EDGE } : { height: MAX_EDGE } }]
    : [];
  const resized = await manipulateAsync(picked.uri, actions, { compress: 0.82, format: SaveFormat.JPEG });

  // 2) 파일 올리기 — 경로 첫 폴더 = 공간(083 저장소 정책)
  const id = Crypto.randomUUID(); // 🔴 전역 crypto 는 앱(Hermes)에 없다 — 웹·시험에서만 되고 폰에서는 늘 실패했다(12-23)
  const path = `${spaceId}/photos/${id}.jpg`;
  const body = await (await fetch(resized.uri)).arrayBuffer();
  const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, body, { contentType: 'image/jpeg', upsert: false });
  if (upErr) throw upErr;

  // 3) 기록
  const { data, error } = await supa
    .from('couple_photos')
    .insert({ id, space_id: spaceId, uploaded_by: userId, taken_on: takenOn, storage_path: path })
    .select('id, space_id, uploaded_by, taken_on, storage_path, created_at')
    .single() as { data: PhotoRow | null; error: Error | null };
  if (error || !data) {
    await supabase.storage.from(BUCKET).remove([path]);
    throw error ?? new Error('couple_photos insert 실패');
  }
  const [photo] = await toPhotos([data]);
  if (!photo) throw new Error('couple_photos 변환 실패');
  return photo;
}

/**
 * 사진 지우기(올린 사람만 — 083 정책). 기록을 먼저 지우고 파일을 지운다.
 * @param photo - 지울 사진
 */
export async function deletePhoto(photo: CouplePhoto): Promise<void> {
  await requireUserId();
  const { error } = await supa.from('couple_photos').delete().eq('id', photo.id) as { error: Error | null };
  if (error) throw error;
  // 파일 지우기 실패는 기록이 이미 없어 화면에 안 보이므로 오류로 올리지 않는다
  // (남은 파일은 공간 정리 예약 작업 — 계획서 단계 F, 아직 없음 — 에서 공간 폴더째 지울 대상)
  await supabase.storage.from(BUCKET).remove([photo.storagePath]);
}
