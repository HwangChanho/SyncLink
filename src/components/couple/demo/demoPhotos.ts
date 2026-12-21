/**
 * demoPhotos — 예시 화면의 «사진» 여섯 장(크레용 그림). 만드는 곳: scripts/brand/demo-photos.mjs
 *
 * 실제 사진과 같은 부품(주소 문자열을 받는다)에 그대로 넣을 수 있게 주소로 바꿔 둔다.
 */
import { Asset } from 'expo-asset';

/* eslint-disable @typescript-eslint/no-require-imports -- 앱에 묶이는 그림은 require 로만 넣을 수 있다 */
const FILES: number[] = [
  require('../../../../assets/demo/photo-1.jpg'),
  require('../../../../assets/demo/photo-2.jpg'),
  require('../../../../assets/demo/photo-3.jpg'),
  require('../../../../assets/demo/photo-4.jpg'),
  require('../../../../assets/demo/photo-5.jpg'),
  require('../../../../assets/demo/photo-6.jpg'),
];
/* eslint-enable @typescript-eslint/no-require-imports */

/** 그림 주소 — 최신 사진부터(홈에는 앞의 두 장이 보인다) */
export const DEMO_PHOTO_URLS: string[] = FILES.map((file) => Asset.fromModule(file).uri);
