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

/**
 * 사진 부품(expo-image)이 읽을 수 있는 주소로 바꾼다.
 * Android 에서 OTA 묶음으로 켜지면, 스토어 앱에 이미 든 그림의 주소가 «file:///android_res/drawable/이름.jpg» 로 온다.
 * 그런 파일은 실제로 없어 사진이 하얗게 비므로(12-31 가상 기기에서 확인) 자원 이름만 남긴다
 * — expo-asset 이 RN Image 에 해 주는 것과 같은 처리다. 다른 주소는 그대로 돌려준다.
 */
export const readableAssetUri = (uri: string): string => uri.replace(/^file:\/\/\/android_res\/[^/]+\/([^/.]+)\.\w+$/, '$1');

/** 그림 주소 — 최신 사진부터(홈에는 앞의 두 장이 보인다) */
export const DEMO_PHOTO_URLS: string[] = FILES.map((file) => readableAssetUri(Asset.fromModule(file).uri));
