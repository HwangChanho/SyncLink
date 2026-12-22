/**
 * saveFiles — 사진을 폰 앨범에 저장하고, 글 파일을 공유 창으로 보낸다(앱). 웹은 saveFiles.web.ts.
 *
 * 앨범은 «추가» 권한만 묻는다 — 앱이 회원의 다른 사진을 볼 일이 없다(iOS 추가 전용 · Android 13 이상은 권한 없이 저장).
 * ⚠️ 그래서 Android 사진·영상·오디오 «읽기» 권한(READ_MEDIA_*)은 app.json 의 expo-media-library
 *    `granularPermissions: []` 로 뺐다. 플러그인 기본값은 셋 다 넣는데, Play 는 이 권한에 사유 신고를 요구하고
 *    한 번 고르는 용도면 거절한다(사진 고르기는 expo-image-picker 의 시스템 선택기가 맡는다).
 *    앨범의 사진을 «읽는» 기능을 새로 만들 때만 다시 넣을 것.
 */
import * as FileSystem from 'expo-file-system/legacy';
import * as MediaLibrary from 'expo-media-library';
import * as Sharing from 'expo-sharing';

/**
 * 앨범에 저장해도 되는지 묻는다(이미 허락했으면 묻지 않는다).
 * @returns 허락했으면 true
 */
export async function askAlbum(): Promise<boolean> {
  return (await MediaLibrary.requestPermissionsAsync(true)).granted;
}

/**
 * 사진 한 장을 받아 앨범에 넣는다. 받은 임시 파일은 바로 지운다.
 * @param url  - 받을 주소(서명 URL)
 * @param name - 파일 이름(확장자 포함 — 앨범이 형식을 이걸로 안다)
 */
export async function savePhoto(url: string, name: string): Promise<void> {
  const target = `${FileSystem.cacheDirectory ?? ''}${name}`;
  const { uri, status } = await FileSystem.downloadAsync(url, target);
  try {
    // 만료·삭제된 주소는 오류 글이 파일로 저장된다 — 그대로 앨범에 넣지 않게 막는다
    if (status !== 200) throw new Error(`사진 받기 실패(${status})`);
    await MediaLibrary.saveToLibraryAsync(uri);
  } finally {
    await FileSystem.deleteAsync(uri, { idempotent: true });
  }
}

/**
 * HTML 파일을 만들어 공유 창을 연다(카톡·메일·파일 앱에 저장 등).
 * @param name - 파일 이름(.html)
 * @param html - 파일 내용
 */
export async function shareHtmlFile(name: string, html: string): Promise<void> {
  const uri = `${FileSystem.cacheDirectory ?? ''}${name}`;
  await FileSystem.writeAsStringAsync(uri, html);
  await Sharing.shareAsync(uri, { mimeType: 'text/html', UTI: 'public.html' });
}
