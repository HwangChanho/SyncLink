/**
 * purge-ended-couples Edge Function — 연결이 끊긴 지 90일 지난 커플 기록을 지운다(2.0 단계 F · 2026-12-21).
 *
 * 하루 한 번 pg_cron `purge-ended-couples-daily`(091)가 부른다. SQL 만으로는 안 되는 이유:
 * Storage 파일은 DB 에서 지울 수 없고(storage.protect_delete 트리거) Storage API 로만 지워진다.
 *
 * 순서
 *   1. couple_ended_at 이 90일 지난 커플 공간 행을 지운다 → 사진·답·그림·기념일 행은 CASCADE 로 함께.
 *      일정·할 일은 각자의 것이라 남는다(LEAD 12-21).
 *   2. couple-media 에서 «공간 행이 없는 폴더»를 지운다 → 방금 지운 공간 + 예전에 파일 삭제가 실패한 것까지.
 * 행을 먼저 지우는 까닭: 조건(90일)을 지우는 문장 안에서 다시 확인하므로, 그 사이 다시 연결한 커플의
 *   파일을 지우는 일이 없다. 파일 삭제가 실패해도 다음 날 2번이 이어서 지운다.
 *
 * 보안: 호출자 = pg_cron(Vault `dispatch_secret`). dispatch-notifications 와 같은 «DB 안에서만 부르는 함수»라
 *   시크릿을 함께 쓴다. config.toml 이 verify_jwt=false 라 첫 줄 검사가 유일한 방어선이다.
 */
import { createClient } from 'npm:@supabase/supabase-js';
// @ts-ignore — Deno 는 배포 시점에 상대 경로를 해석한다.
import { requireSharedSecret } from '../_shared/serviceAuth.ts';
// @ts-ignore — 위와 같은 이유
import { removeStoragePrefix } from '../_shared/storageCleanup.ts';

/** 보관 기간(일) — 앱의 COUPLE_KEEP_DAYS(src/lib/coupleArchive.ts)·090 my_ended_couples 와 같은 값 */
const KEEP_DAYS = 90;
/** 커플 사진·그림 버킷(첫 폴더 = 공간 id) */
const BUCKET = 'couple-media';
/** 폴더 목록을 읽는 단위이자 공간이 있는지 묻는 단위 */
const FOLDER_PAGE = 100;

/** JSON 응답 */
function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

Deno.serve(async (req: Request): Promise<Response> => {
  const denied = requireSharedSecret(req, 'DISPATCH_SECRET');
  if (denied) return denied;

  const supabase = createClient(
    Deno.env.get('SUPABASE_URL') ?? '',
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '',
    { auth: { autoRefreshToken: false, persistSession: false } },
  );

  try {
    // ── 1. 기한이 지난 공간 행 ────────────────────────────────────────────────
    const cutoff = new Date(Date.now() - KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString();
    const { data: purged, error: purgeError } = await supabase
      .from('spaces').delete()
      .eq('type', 'couple').lt('couple_ended_at', cutoff)
      .select('id');
    if (purgeError) throw purgeError;
    // 옛 앱에서 넣은 공간 표지 사진(avatars/space-covers/{spaceId}/)
    for (const { id } of purged ?? []) await removeStoragePrefix(supabase, 'avatars', `space-covers/${id}`);

    // ── 2. 주인 없는 폴더 ─────────────────────────────────────────────────────
    const orphans: string[] = [];
    for (let offset = 0; ; offset += FOLDER_PAGE) {
      const { data: folders, error: listError } = await supabase.storage.from(BUCKET).list('', { limit: FOLDER_PAGE, offset });
      if (listError) throw listError;
      const ids = (folders ?? []).filter((f) => f.id === null).map((f) => f.name);
      if (ids.length > 0) {
        // 🔴 조회가 실패하면 «모두 주인 없음»으로 보이므로 반드시 던진다
        const { data: alive, error: aliveError } = await supabase.from('spaces').select('id').in('id', ids);
        if (aliveError || !alive) throw aliveError ?? new Error('spaces 조회 결과 없음');
        const aliveIds = new Set(alive.map((s) => s.id as string));
        orphans.push(...ids.filter((id) => !aliveIds.has(id)));
      }
      if ((folders ?? []).length < FOLDER_PAGE) break;
    }
    let files = 0;
    for (const id of orphans) files += await removeStoragePrefix(supabase, BUCKET, id);

    console.log(`[purge-ended-couples] spaces=${purged?.length ?? 0} folders=${orphans.length} files=${files}`);
    return json({ spaces: purged?.length ?? 0, folders: orphans.length, files });
  } catch (err) {
    const message = err instanceof Error ? err.message : JSON.stringify(err);
    console.error('[purge-ended-couples]', message);
    return json({ error: message }, 500);
  }
});
