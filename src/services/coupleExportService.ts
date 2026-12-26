/**
 * coupleExportService — 커플 기록 내보내기: 사진은 앨범에, 답·그림·일정은 파일 하나로(LEAD 12-21).
 * 끊기 전(먼저 내보내기)에도, 끊긴 뒤 보관 중에도 같은 길을 쓴다.
 */
import type { TFunction } from 'i18next';
import { buildArchiveHtml, type CoupleArchive } from '@/lib/coupleArchive';
import { formatLocalDate } from '@/lib/coupleDays';
import type { SupportedLocale } from '@/lib/i18n';
import { askAlbum, savePhoto, shareHtmlFile } from '@/lib/saveFiles';
import { signPhotoPaths } from './couplePhotoService';
import { supa } from './space/_internals';

/** 한꺼번에 받는 사진 수 — 느린 인터넷에서도 서명 주소(1시간)가 만료되지 않게 받을 만큼만 주소를 만든다 */
const BATCH = 4;

/** 앨범 저장을 허락하지 않음 — 화면이 이 오류만 다른 말로 알린다 */
export class AlbumDeniedError extends Error {}

/**
 * 기록을 내보낸다.
 *
 * @param input.spaceId    - 커플 공간 id(끊긴 공간 포함)
 * @param input.myName     - 파일에 적을 내 이름
 * @param input.onProgress - 사진을 한 묶음 저장할 때마다(저장을 마친 수, 전체 수)
 * @returns 저장하지 못한 사진 수(0 = 모두 성공)
 * @throws AlbumDeniedError — 사진이 있는데 앨범 저장을 허락하지 않음(답·그림·일정 파일은 그래도 만든다). 그 밖은 서버·파일 오류
 */
export async function exportCouple(input: {
  spaceId: string;
  myName: string;
  locale: SupportedLocale;
  t: TFunction;
  onProgress: (done: number, total: number) => void;
}): Promise<number> {
  const { data, error } = await supa.rpc('couple_archive', { p_space: input.spaceId }) as {
    data: CoupleArchive | null; error: { message?: string } | null;
  };
  if (error || !data) throw new Error(error?.message ?? 'couple_archive 실패');

  // 1) 사진 → 앨범. 몇 장이 실패해도 나머지는 계속한다
  const { photos } = data;
  let failed = 0;
  const denied = photos.length > 0 && !(await askAlbum());
  if (photos.length > 0 && !denied) {
    for (let i = 0; i < photos.length; i += BATCH) {
      input.onProgress(i, photos.length);
      const batch = photos.slice(i, i + BATCH);
      const urls = await signPhotoPaths(batch.map((p) => p.path));
      const results = await Promise.allSettled(batch.map(async (p, k) => {
        const url = urls.get(p.path);
        if (!url) throw new Error('사진 주소 없음');
        // 이름 = 찍은 날 + 순번 → 앨범·폴더에서 날짜순으로 늘어선다
        await savePhoto(url, `uriharu-${p.taken_on}-${i + k + 1}.${p.path.split('.').pop() ?? 'jpg'}`);
      }));
      failed += results.filter((r) => r.status === 'rejected').length;
    }
    input.onProgress(photos.length, photos.length);
  }

  // 2) 답·그림·일정 → 파일 하나
  if (data.answers.length > 0 || data.drawings.length > 0 || data.letters.length > 0 || data.events.length > 0) {
    await shareHtmlFile(
      `uriharu-${formatLocalDate(new Date())}.html`,
      buildArchiveHtml(data, input.myName, input.locale, input.t),
    );
  }
  if (denied) throw new AlbumDeniedError();
  return failed;
}
