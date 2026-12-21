/**
 * saveFiles(웹) — 브라우저에는 앨범도 파일 공유 창도 없어 «내려받기»로 대신한다. 앱은 saveFiles.ts.
 */

/** 내려받기 한 번 — 숨은 링크를 눌러 파일로 저장한다 */
function download(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  // 브라우저가 파일을 다 집어 간 뒤에 놓아준다
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** 웹은 물을 권한이 없다 */
export function askAlbum(): Promise<boolean> {
  return Promise.resolve(true);
}

/** 사진 한 장 내려받기 — 인자는 saveFiles.ts 와 같다 */
export async function savePhoto(url: string, name: string): Promise<void> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`사진 받기 실패(${res.status})`);
  download(await res.blob(), name);
}

/** HTML 파일 내려받기 — 인자는 saveFiles.ts 와 같다 */
export function shareHtmlFile(name: string, html: string): Promise<void> {
  download(new Blob([html], { type: 'text/html;charset=utf-8' }), name);
  return Promise.resolve();
}
