/**
 * UpdateWall — «업데이트해 주세요» 전체 화면. 닫을 수 없고, 단추는 스토어로 간다.
 *
 * 쓰는 곳 둘:
 *  1) 2.1.0 이상 앱 — 루트 레이아웃이 최소 버전보다 낮다고 판정했을 때
 *  2) 옛 앱(1.5.0~2.0.1)에 OTA 로 보내는 묶음 — scripts/update-wall/index.js
 * 🔴 2) 때문에 **React Native 기본 부품만** 쓴다. 옛 앱에 없는 네이티브 부품을 부르면 앱이 꺼진다.
 */
// eslint-disable-next-line @typescript-eslint/no-restricted-imports -- 옛 앱 묶음에는 브랜드 글꼴이 없다(위 2)
import { Image, Linking, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

/** coupleTheme 의 CRAYON 과 같은 색 — 그 파일은 글꼴까지 끌고 와서 옛 앱이 받을 묶음이 커진다 */
const COLOR = { paper: '#FBF4E8', ink: '#3E3631', coral: '#EE8577', onCoral: '#FFFFFF' } as const;

/** 스토어 주소 — Android 는 Play 앱이 없으면 웹 주소로 연다 */
const IOS_STORE = 'https://apps.apple.com/app/id6763083903';
const PLAY_APP = 'market://details?id=io.synclink.app';
const PLAY_WEB = 'https://play.google.com/store/apps/details?id=io.synclink.app';

/** 옛 앱 묶음에는 번역 파일이 없어 글을 여기 둔다 */
const COPY = {
  ko: { title: '새 버전이 나왔어요', body: '업데이트하면 바로 이어서 쓸 수 있어요.', button: '업데이트' },
  en: { title: 'A new version is here', body: 'Update the app to keep using it.', button: 'Update' },
  ja: { title: '新しいバージョンが出ました', body: 'アップデートすると、すぐに続けて使えます。', button: 'アップデート' },
  zh: { title: '新版本来了', body: '更新后即可继续使用。', button: '更新' },
} as const;

/**
 * 언어 표시(«ko-KR»·«zh-Hans»)에 맞는 글. 모르는 언어는 영어.
 * @param language - 언어 표시
 */
export function wallCopy(language: string) {
  const key = language.slice(0, 2).toLowerCase();
  return key in COPY ? COPY[key as keyof typeof COPY] : COPY.en;
}

/** 스토어의 우리하루 페이지를 연다. */
async function openStore(): Promise<void> {
  if (Platform.OS === 'ios') {
    await Linking.openURL(IOS_STORE).catch(() => undefined);
    return;
  }
  await Linking.openURL(PLAY_APP).catch(() => Linking.openURL(PLAY_WEB)).catch(() => undefined);
}

/** @param language - 화면 글의 언어 표시(앱 안에서는 앱 언어, 옛 앱 묶음에서는 기기 언어) */
export function UpdateWall({ language }: { language: string }) {
  const copy = wallCopy(language);
  return (
    <View style={styles.cover} accessibilityViewIsModal>
      {/* 글자를 아주 크게 쓰는 기기에서도 단추까지 내려갈 수 있게 */}
      <ScrollView contentContainerStyle={styles.content}>
        <Image source={require('../../../images/UriharuLogo_mono.png')} style={styles.art} accessible={false} />
        <Text style={styles.title} accessibilityRole="header">{copy.title}</Text>
        <Text style={styles.body}>{copy.body}</Text>
        <Pressable
          onPress={() => void openStore()}
          accessibilityRole="button"
          testID="update-wall-button"
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        >
          <Text style={styles.label}>{copy.button}</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  // 앱 전체를 덮는다 — Android 는 elevation 도 있어야 위로 온다
  cover: { ...StyleSheet.absoluteFillObject, backgroundColor: COLOR.paper, zIndex: 1000, elevation: 1000 },
  content: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 64 },
  art: { width: 180, height: 180 },
  title: { fontSize: 24, lineHeight: 32, fontWeight: '700', color: COLOR.ink, textAlign: 'center' },
  body: { marginTop: 8, fontSize: 16, lineHeight: 24, color: COLOR.ink, textAlign: 'center' },
  button: {
    marginTop: 32, minHeight: 56, width: '100%', maxWidth: 320, borderRadius: 28, paddingHorizontal: 20, paddingVertical: 12,
    alignItems: 'center', justifyContent: 'center', backgroundColor: COLOR.coral,
  },
  pressed: { transform: [{ scale: 0.96 }] },
  label: { fontSize: 17, lineHeight: 24, fontWeight: '700', color: COLOR.onCoral, textAlign: 'center' },
});
