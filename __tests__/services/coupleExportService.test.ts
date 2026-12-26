/** 내보내기 순서 — 앨범 허락 → 사진(몇 장 실패해도 계속) → 글 파일 */
import type { TFunction } from 'i18next';
import { AlbumDeniedError, exportCouple } from '@/services/coupleExportService';
import { signPhotoPaths } from '@/services/couplePhotoService';
import { askAlbum, savePhoto, shareHtmlFile } from '@/lib/saveFiles';
import { supa } from '@/services/space/_internals';

jest.mock('@/lib/saveFiles');
jest.mock('@/services/couplePhotoService');
jest.mock('@/services/space/_internals', () => ({ supa: { rpc: jest.fn() } }));

const rpc = supa.rpc as unknown as jest.Mock;
const t = ((key: string) => key) as unknown as TFunction;
const EVENT = { title: '저녁', start_at: '2026-12-20T10:00:00Z', all_day: false, location: null, memo: null, mine: true };
const photos = (n: number) => Array.from({ length: n }, (_, i) => ({ path: `s/photos/${i}.jpg`, taken_on: '2026-12-20' }));
const run = (onProgress = jest.fn()) => exportCouple({ spaceId: 's', myName: '지우', locale: 'ko', t, onProgress });

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(askAlbum).mockResolvedValue(true);
  jest.mocked(signPhotoPaths).mockImplementation((paths) => Promise.resolve(new Map(paths.map((p) => [p, `https://x/${p}`]))));
  jest.mocked(savePhoto).mockResolvedValue(undefined);
});
const archive = (over: object) => rpc.mockResolvedValue({ data: { partner: null, started_on: null, photos: [], answers: [], drawings: [], letters: [], events: [], ...over }, error: null });

describe('exportCouple', () => {
  it('사진을 모두 저장하고 글 파일을 한 번 보낸다', async () => {
    archive({ photos: photos(6), events: [EVENT] });
    const onProgress = jest.fn();
    expect(await run(onProgress)).toBe(0);
    expect(savePhoto).toHaveBeenCalledTimes(6);
    expect(jest.mocked(savePhoto).mock.calls[5]).toEqual(['https://x/s/photos/5.jpg', 'uriharu-2026-12-20-6.jpg']);
    expect(onProgress.mock.calls).toEqual([[0, 6], [4, 6], [6, 6]]);
    expect(shareHtmlFile).toHaveBeenCalledTimes(1);
  });

  it('몇 장이 실패해도 나머지와 글 파일은 계속하고 실패 수를 돌려준다', async () => {
    archive({ photos: photos(3), events: [EVENT] });
    jest.mocked(signPhotoPaths).mockResolvedValue(new Map([['s/photos/0.jpg', 'u0'], ['s/photos/1.jpg', 'u1']]));
    jest.mocked(savePhoto).mockRejectedValueOnce(new Error('404'));
    expect(await run()).toBe(2);
    expect(shareHtmlFile).toHaveBeenCalledTimes(1);
  });

  it('앨범 저장을 허락하지 않아도 글 파일은 만들고, 사진을 못 담은 것을 알린다', async () => {
    archive({ photos: photos(1), events: [EVENT] });
    jest.mocked(askAlbum).mockResolvedValue(false);
    await expect(run()).rejects.toBeInstanceOf(AlbumDeniedError);
    expect(savePhoto).not.toHaveBeenCalled();
    expect(shareHtmlFile).toHaveBeenCalledTimes(1);
  });

  it('사진이 없으면 앨범 허락을 묻지 않는다 · 글도 없으면 파일을 만들지 않는다', async () => {
    archive({});
    expect(await run()).toBe(0);
    expect(askAlbum).not.toHaveBeenCalled();
    expect(shareHtmlFile).not.toHaveBeenCalled();
  });
});
