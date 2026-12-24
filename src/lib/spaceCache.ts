/**
 * spaceCache — 상대(공간)마다 마지막으로 읽은 값을 앱이 켜져 있는 동안만 들고 있는다.
 *
 * 상대를 바꾸거나 탭 화면이 다시 만들어질 때, 서버를 기다리는 동안 빈 화면 대신 이 값을 먼저 보인다.
 * 🔴 «먼저 보이는 값»일 뿐이다 — 쓰는 곳은 늘 이어서 서버에서 다시 읽어 덮는다.
 * 🔴 열쇠에 공간 id 가 들어가 상대끼리 섞이지 않는다. 로그아웃하면 forgetSpaces 로 모두 지운다.
 * 기기 저장소에는 남기지 않는다(답·일정은 사적인 글이다).
 */

/** 들고 있는 값의 종류와 모양은 쓰는 곳이 정한다 */
const box = new Map<string, unknown>();

/**
 * @param kind    - 값 종류(«photos» 등)
 * @param spaceId - 공간 id
 * @returns 들고 있던 값. 없으면 undefined
 */
export function recall<T>(kind: string, spaceId: string | null | undefined): T | undefined {
  return spaceId ? (box.get(`${kind}:${spaceId}`) as T | undefined) : undefined;
}

/** 값을 들고 있는다(같은 종류·공간이면 덮는다) */
export function remember<T>(kind: string, spaceId: string, value: T): void {
  box.set(`${kind}:${spaceId}`, value);
}

/** 모두 지운다 — 로그아웃·탈퇴 */
export function forgetSpaces(): void {
  box.clear();
}
