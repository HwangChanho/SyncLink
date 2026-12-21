/**
 * storageCleanup — Storage 폴더를 통째로 지운다(탈퇴·90일 지난 커플 기록 삭제가 같이 쓴다).
 *
 * Storage 객체는 DB 행과 FK 로 묶여 있지 않아 행을 지워도 파일이 남는다(2026-10-05 실측:
 * 탈퇴한 사용자의 프로필 사진 5장·일정 사진 1장이 그대로 남아 있었다).
 */

/** list() 한 번에 받는 수 = remove() 한 번에 보내는 수(Storage API 상한 1000) */
const PAGE = 1000;

/**
 * 버킷 안에서 prefix(폴더) 아래의 파일을 하위 폴더까지 전부 지운다.
 *
 * @param client  service role 클라이언트(RLS 를 넘어 남의 폴더도 지울 수 있어야 한다)
 * @param bucket  버킷 이름 (예: 'couple-media')
 * @param prefix  지울 폴더 경로 (예: '{spaceId}') — 끝에 '/' 없이
 * @returns       지운 파일 수
 * @throws        목록·삭제 요청이 실패하면 그대로 던진다 — 호출부가 기록하고 계속할지 정한다.
 * 주의: list() 는 폴더를 id=null 항목으로 돌려준다 → 그 경우 재귀로 내려간다.
 *       다 모은 뒤에 지운다 — 지우면서 다음 쪽을 읽으면 순서가 당겨져 건너뛰는 파일이 생긴다.
 */
export async function removeStoragePrefix(
  // deno-lint-ignore no-explicit-any -- 함수마다 supabase-js 를 다른 주소에서 가져와 타입이 서로 다르다
  client: any,
  bucket: string,
  prefix: string,
): Promise<number> {
  // 1) 하위 폴더까지 내려가며 파일 경로를 모은다.
  const files: string[] = [];
  const walk = async (dir: string): Promise<void> => {
    for (let offset = 0; ; offset += PAGE) {
      const { data, error } = await client.storage.from(bucket).list(dir, { limit: PAGE, offset });
      if (error) throw error;
      const items = (data ?? []) as { id: string | null; name: string }[];
      for (const item of items) {
        const path = `${dir}/${item.name}`;
        if (item.id === null) await walk(path); // 폴더
        else files.push(path);                  // 파일
      }
      if (items.length < PAGE) return;
    }
  };
  await walk(prefix);

  // 2) 나눠서 지운다.
  for (let i = 0; i < files.length; i += PAGE) {
    const { error } = await client.storage.from(bucket).remove(files.slice(i, i + PAGE));
    if (error) throw error;
  }
  return files.length;
}
