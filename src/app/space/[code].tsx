/**
 * 초대 링크 주소(https://synclink.pages.dev/space/<코드>) → 초대 수락 화면.
 *
 * 스토어에 있는 앱의 유니버설/앱 링크가 `/space/` 로 묶여 있어(app.json associatedDomains·intentFilters) 주소를 바꾸지 않는다.
 * 1.x 의 그룹 공간 화면이 쓰던 자리다 — 2.0 에서 그룹 공간은 없어졌다.
 */
import { Redirect, useLocalSearchParams } from 'expo-router';

export default function InviteLink() {
  const { code } = useLocalSearchParams<{ code: string }>();
  return <Redirect href={`/couple/accept/${encodeURIComponent(code)}`} />;
}
