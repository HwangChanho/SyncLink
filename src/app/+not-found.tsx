/** 없는 주소(2.0 에서 없앤 옛 화면의 링크·즐겨찾기 등) → 홈. 두지 않으면 expo-router 의 영어 오류 화면이 뜬다. */
import { Redirect } from 'expo-router';

export default function NotFound() {
  return <Redirect href="/" />;
}
