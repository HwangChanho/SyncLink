/** 예시 사진 주소 — Android OTA 에서 하얗게 비던 것(12-31) */
import { DEMO_PHOTO_URLS, readableAssetUri } from '@/components/couple/demo/demoPhotos';

describe('readableAssetUri', () => {
  it('앱에 든 Android 그림은 자원 이름만 남긴다', () => {
    expect(readableAssetUri('file:///android_res/drawable/assets_demo_photo1.jpg')).toBe('assets_demo_photo1');
    expect(readableAssetUri('file:///android_res/drawable-mdpi/assets_demo_photo2.jpg')).toBe('assets_demo_photo2');
  });

  it('내려받은 파일·웹 주소·이미 이름인 것은 그대로 둔다', () => {
    for (const uri of ['file:///data/user/0/app/files/.expo-internal/a1b2.jpg', 'https://example.com/a/photo-1.jpg', 'assets_demo_photo1']) {
      expect(readableAssetUri(uri)).toBe(uri);
    }
  });

  it('여섯 장이 모두 있다', () => expect(DEMO_PHOTO_URLS).toHaveLength(6));
});
