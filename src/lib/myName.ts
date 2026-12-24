/**
 * myName — 내 이름이 «직접 정한 이름»인지 가른다.
 *
 * 가입할 때 로그인 회사가 이름을 주지 않으면 서버(handle_new_user)가 이메일 앞부분을 이름으로 넣는다.
 * 그대로 두면 상대에게 이메일 일부(Apple 은 뜻 없는 글자)가 보이므로, 연결하기 전에 한 번 묻는다.
 */

/**
 * @param nickname - 지금 이름
 * @param email    - 가입 이메일
 * @returns 이메일 앞부분·빈 이름·서버 기본값이면 true(= 물어봐야 한다)
 */
export function isAutoName(nickname: string | null | undefined, email: string | null | undefined): boolean {
  const name = nickname?.trim() ?? '';
  if (!name || name === 'User') return true;
  const front = email?.split('@')[0] ?? '';
  return front !== '' && name.toLowerCase() === front.toLowerCase();
}
