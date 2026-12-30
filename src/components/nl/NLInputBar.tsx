/**
 * NLInputBar
 *
 * Floating input bar at the bottom of the Home and Calendar screens.
 * Users type a natural-language event description; the component parses
 * it via aiService.parseNaturalLanguage and shows a preview → confirm flow.
 *
 * State machine:
 *   idle → loading (awaiting parse) → preview (ConfirmModal visible)
 *     → idle (on dismiss / after confirm / after navigate-to-edit)
 *
 * On "확인": calls createEvent, closes modal, clears input.
 * On "직접 입력": navigates to /event/create with parsed values as query params.
 * On limit error: shows a toast-style snackbar.
 */

import { useState, useRef, useCallback, useEffect, useLayoutEffect } from 'react';
import {
  View,
  Pressable,
  ActivityIndicator,
  Image,
  StyleSheet,
  Keyboard,
  Alert,
  Platform,
  ScrollView,
  AppState,
} from 'react-native';
import Animated, { useAnimatedKeyboard, useAnimatedStyle } from 'react-native-reanimated';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
// New Arch (SDK54): @react-native-voice/voice is unmaintained and non-functional
// under the New Architecture. voiceCompat is a drop-in shim over
// expo-speech-recognition (also adds the previously-missing mic permission request).
import Voice, { type SpeechResultsEvent, type SpeechErrorEvent } from '@/lib/voiceCompat';
import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import { ConfirmModal } from './ConfirmModal';
import { MultiEventConfirmSheet } from './MultiEventConfirmSheet';
import { buildCreateInput } from '@/lib/nlCreateInput';
import { useNLRequestStore, type NLAttachedImage } from '@/stores/nlRequestStore';
import { QuotaExceededSheet } from '@/components/ai/QuotaExceededSheet';
import { FreeBannerAd } from '@/components/ads/FreeBannerAd';
import { MAX_NL_IMAGES } from '@/services/aiService';
import { useAndroidKeyboardInset } from '@/hooks/useAndroidKeyboardInset';
import { useVoicePostProcess } from '@/hooks/useVoicePostProcess';
import { createEvent } from '@/services/eventService';
import { useAuthStore } from '@/stores/authStore';
import { useLoginPromptStore } from '@/stores/loginPromptStore';
import { useNLFocusStore } from '@/stores/nlFocusStore';
import { logError } from '@/lib/errorLogger';
import { useEventStore } from '@/stores/eventStore';
import { useCoupleStore } from '@/stores/coupleStore';
import { useSubscriptionStore } from '@/stores/subscriptionStore';
import { withWait } from '@/stores/waitStore';
import type { NLParseResult, EventSummary } from '@/types';
import { useColors } from '@/hooks/useColors';
import type { ThemePalette } from '@/constants/coupleTheme';
import { spacing, radius } from '@/constants/spacing';
import { textStyles } from '@/constants/typography';
import { Text, TextInput } from '@/components/common/AppText';

/**
 * 웹에서 입력바 아래에 두는 여백(px).
 *
 * 네이티브는 탭바가 insets.bottom 만큼 띄워 주지만 **웹은 그 inset 이 0** 이라
 * 입력창이 브라우저 창 바닥에 붙는다(2026-09-02 LEAD 지적: "여백을 좀 줘").
 * 🔴 네이티브 값은 건드리지 않는다 — Build 44 실기 피드백이 정확히 반대였다
 *    ("텍스트필드 좀더 낮춰야").
 */
const WEB_INPUT_BOTTOM_GAP = 24;

/**
 * 네이티브에서 **키보드가 닫혀 있을 때** 입력바를 탭바 위로 띄우는 여백(px).
 *
 * 종전에는 이 값이 없어(paddingBottom = keyboard.height, 키보드 없으면 0)
 * 입력창이 탭바에 딱 붙었다(2026-09-03 LEAD 스크린샷).
 * 🔴 키보드가 올라온 동안에는 이 여백을 더하지 않는다 — Build-76 의
 *    "추가 여백 없이"가 그 상황을 말한 것이고, 더하면 키보드에서 떠 보인다.
 */
const NATIVE_INPUT_BOTTOM_GAP = 12;

/** 입력창 최소/최대 높이. 스타일과 웹 높이 계산이 **같은 값**을 봐야 어긋나지 않는다. */
const INPUT_MIN_HEIGHT = 36;
/** 4줄(lineHeight 20 × 4) + 위아래 여유. 넘으면 안에서 스크롤한다. */
const INPUT_MAX_HEIGHT = 90;

// ─── Types ────────────────────────────────────────────────────────────────────

type InputState = 'idle' | 'loading' | 'preview';

interface Props {
  /** Called after a new event is successfully created (e.g. to refresh the view). */
  onEventCreated?: () => void;
  /**
   * 2.0 — 앱 색(다크 모드·강조색을 따름) 대신 쓸 색표. 둘의 캘린더(크레용 종이 바탕 고정)가 CRAYON_PALETTE 를 넘긴다.
   * 없으면 지금처럼 앱 색.
   */
  palette?: ThemePalette;
}

// ─── Pre-fill serialization ───────────────────────────────────────────────────

/**
 * Serializes NLParseResult fields into a flat object of URL query params
 * that /event/create can read via useLocalSearchParams.
 *
 * Only string/date/boolean primitives are included; complex nested objects
 * are serialised as ISO-8601 strings so Expo Router can pass them as params.
 */
/**
 * v1.2.8 — 결과가 "조정 필요" 한지 판단.
 *
 * 트리거 (any → 미리 채운 일정 만들기 화면으로 이동, 2.0 부터. 예전엔 AI 비서 모달):
 *  1. confidence === 'low'                      — 추출 실패 신호 명확
 *  2. confidence === 'medium' AND startAt 없음  — 시간 모호
 *  3. title 이 비어있거나 40자 초과              — 잡설 그대로 들어옴
 *  4. error 가 있고 noEventFound 도 아님         — AI fallback fail
 */
function shouldHandoffToAssistant(result: NLParseResult): boolean {
  if (result.error && !result.noEventFound) return true;
  if (result.confidence === 'low') return true;

  const titleVal = result.parsed.title?.value;
  if (!titleVal || titleVal.length > 40) return true;

  const hasStart = !!result.parsed.startAt?.value;
  if (result.confidence === 'medium' && !hasStart) return true;

  return false;
}

function buildPrefillParams(result: NLParseResult): Record<string, string> {
  const p = result.parsed;
  const params: Record<string, string> = {};

  if (p.title?.value)   params.title   = p.title.value;
  if (p.startAt?.value) params.startAt = p.startAt.value.toISOString();
  if (p.endAt?.value)   params.endAt   = p.endAt.value.toISOString();
  if (p.location?.value) params.location = p.location.value;
  if (p.allDay?.value)  params.allDay  = 'true';
  if (p.repeatType?.value && p.repeatType.value !== 'none') {
    params.repeatType = p.repeatType.value;
  }
  // v1.2.8 — custom_weekly 일 때 weeklyDays [0..6] 배열을 CSV 로 전달.
  // create.tsx 에서 repeatWeekdays 로 prefill 됨.
  if (p.repeatType?.value === 'custom_weekly' && p.weeklyDays?.value && p.weeklyDays.value.length > 0) {
    params.repeatWeekdays = p.weeklyDays.value.join(',');
  }

  return params;
}

/**
 * store 액션 래퍼들 — **일부러 컴포넌트 밖에 둔다.**
 *
 * zustand 액션은 참조가 안정적이라 selector 로 받아도 되지만, 그러면
 * react-hooks/exhaustive-deps 가 모든 useCallback/useEffect 에 그 이름을
 * deps 로 요구해 경고가 10개 넘게 늘어난다(실제로 그랬다).
 * 모듈 스코프 함수는 렌더마다 바뀌지 않으므로 deps 대상이 아니다.
 */
/** 앱 언어 → 음성 인식 언어 */
const SPEECH_LOCALE: Record<string, string> = { ko: 'ko-KR', en: 'en-US', ja: 'ja-JP', zh: 'zh-CN' };

/** AI 에 보내는 사진의 긴 변(px). 시간표·대화 캡처의 작은 글자가 읽히면서 요청이 커지지 않는 크기 */
const AI_IMAGE_MAX_SIDE = 1568;

/**
 * 고른 사진을 AI 에 보낼 크기로 줄인다(긴 변 1568px · JPEG).
 * @param asset - 고른 사진
 * @returns 첨부할 사진. 못 읽으면 null
 */
async function shrinkForAi(asset: ImagePicker.ImagePickerAsset): Promise<NLAttachedImage | null> {
  const { width, height } = asset;
  const resize = Math.max(width, height) <= AI_IMAGE_MAX_SIDE ? []
    : [{ resize: width >= height ? { width: AI_IMAGE_MAX_SIDE } : { height: AI_IMAGE_MAX_SIDE } }];
  try {
    const out = await manipulateAsync(asset.uri, resize, { compress: 0.7, format: SaveFormat.JPEG, base64: true });
    return out.base64 ? { uri: out.uri, base64: out.base64, mediaType: 'image/jpeg' } : null;
  } catch (error) {
    void logError({ context: 'nl.attach.shrink', error });
    return null;
  }
}

const setDraftText = (t: string) => useNLRequestStore.getState().setText(t);
const setDraftImages = (u: (prev: NLAttachedImage[]) => NLAttachedImage[]) =>
  useNLRequestStore.getState().setImages(u);
const submitDraft = () => useNLRequestStore.getState().submit();
const markDraftBackgrounded = () => useNLRequestStore.getState().markBackgrounded();
const hydrateDraft = () => useNLRequestStore.getState().hydrate();

// ─── Component ────────────────────────────────────────────────────────────────

export function NLInputBar({ onEventCreated, palette }: Props) {
  // Resolve active theme colors for dark mode support (TASK-700)
  const { t, i18n } = useTranslation();
  const appColors = useColors();
  const colors = palette ?? appColors;
  const styles = makeStyles(colors);

  const router = useRouter();
  const upsertEvent = useEventStore(s => s.upsertEvent);
  const { canUseAI, consumeAI } = useSubscriptionStore();

  const eventsByDate = useEventStore(s => s.eventsByDate);
  /**
   * v1.4.12 — 입력 텍스트와 첨부 사진을 **store 로 올렸다**(LEAD 지시).
   * 컴포넌트 로컬이면 탭 이동·백그라운드·강제종료에 그대로 날아간다.
   * store 는 홈/캘린더의 두 NLInputBar 가 공유하므로 "쓰던 것"이 하나로 유지되고,
   * 초안은 AsyncStorage 에 남아 앱을 강제종료해도 복구된다.
   */
  const text = useNLRequestStore((s) => s.text);
  const attachedImages = useNLRequestStore((s) => s.images);
  const [inputState, setInputState] = useState<InputState>('idle');

  const [parseResult, setParseResult] = useState<NLParseResult | null>(null);
  // Build-51 — when the user enumerates multiple events ("내일 9시 회의,
  // 12시 점심") aiService returns >1 result. We hold the
  // pending tail here while the user steps through them one by one via
  // ConfirmModal so each event still gets a per-event confirm/edit UX.
  const [pendingResults, setPendingResults] = useState<NLParseResult[]>([]);
  /**
   * v1.4.12 — 결과가 2건 이상이면 한 건씩 확인시키지 않고 **리스트로 모아** 보여 준다
   * (LEAD: "하나씩 떠서 확인 누르는게 아니라"). 시간표 한 장에서 30건이 나오는
   * 지금은 순차 확인이 사실상 못 쓰는 흐름이다.
   */
  const [multiResults, setMultiResults] = useState<NLParseResult[]>([]);
  // 2.0 — 말로 넣은 일정은 늘 둘의 캘린더에 올라간다(만들기 화면의 기본값과 같다). 전에는 확인 창에서
  //        공간을 직접 고르지 않으면 상대에게 안 보였다.
  const coupleSpaceId = useCoupleStore((s) => s.couple?.spaceId ?? null);
  /** 입력창 위 안내 한 줄 — showNotice 로만 바꾼다 */
  const [notice, setNotice] = useState('');
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /**
   * 안내 한 줄을 잠깐 보인다. 입력 상태와 따로 둔다 — 예전엔 상태가 'error' 일 때만 그려서
   * 저장 뒤 바로 'idle' 이 되는 «겹치는 일정»·«몇 개 실패» 안내가 한 번도 안 보였다(12-21).
   */
  const showNotice = useCallback((message: string) => {
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    setNotice(message);
    noticeTimer.current = setTimeout(() => setNotice(''), 4000);
  }, []);
  useEffect(() => () => { if (noticeTimer.current) clearTimeout(noticeTimer.current); }, []);
  const [isListening, setIsListening] = useState(false);
  // v1.1 Phase 1 — STT 결과를 AI 로 후보정한 뒤 모호한 해석이 둘 이상이면
  // 사용자가 한 번에 고를 수 있도록 chip 으로 노출. 비어있으면 chip 영역
  // 자체를 렌더하지 않는다.
  const [voiceAlternatives, setVoiceAlternatives] = useState<string[]>([]);
  const { refine: refineVoice } = useVoicePostProcess();
  /**
   * When true, the QuotaExceededSheet is displayed instead of routing to
   * the paywall (Sprint 14 TASK-1404).
   */
  const [quotaSheetVisible, setQuotaSheetVisible] = useState(false);
  /**
   * 첨부된 사진 (Vision NL — 시간표·카톡 예약 캡쳐 등). 비어 있으면 text-only 흐름.
   * uri 는 thumbnail 표시용, base64 + mediaType 는 Edge Function 전송용.
   * 사용자가 send 하면 server quota (parse-event-vision: free 1일 2회) 적용.
   *
   * v1.4.11 — 한 장 → 최대 {@link MAX_NL_IMAGES} 장(LEAD 요청).
   * 배열 순서 = 사용자가 고른 순서 = 모델이 보는 순서.
   */
  /**
   * 요청이 도는 동안 앱이 백그라운드로 갔는지.
   *
   * iOS 는 백그라운드에서 진행 중인 fetch 를 곧 중단시킨다. 특히 사진 첨부
   * 요청은 Vision 모델이라 오래 걸려 잘 끊긴다(2026-09-06 LEAD 보고
   * "ai 요청중에 백그라운드로 나가면 실패"). RN 에서 그 요청을 살려 둘
   * 표준 수단은 없으므로, **왜 실패했는지 정확히 알려 주는 것**까지 한다.
   * 입력 텍스트와 첨부 사진은 실패 시 지우지 않으므로 그대로 다시 보내면 된다.
   */
  const backgroundedDuringRequest = useRef(false);
  /** AppState 리스너에서 최신 inputState 를 읽기 위한 미러. */
  const inputStateRef = useRef<InputState>('idle');
  useEffect(() => { inputStateRef.current = inputState; }, [inputState]);
  // 앱 시작 시 1회 — 강제종료로 잃었던 초안(텍스트 + 사진)을 되살린다.
  useEffect(() => { void hydrateDraft(); }, []);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      // 요청이 도는 중에 앱을 벗어난 경우만 표시해 둔다.
      if (next !== 'active' && inputStateRef.current === 'loading') {
        backgroundedDuringRequest.current = true;
        markDraftBackgrounded();
      }
    });
    return () => sub.remove();
  }, []);
  /**
   * Live keyboard height, read straight from the platform IME insets.
   *
   * 2026-08-09 — 이전에는 `Keyboard.addListener` 의 endCoordinates 를 state 로
   * 받아 썼고, Android 는 `windowSoftInputMode=adjustResize` 가 레이아웃을
   * 줄여주니 이건 보조 수단이라고 가정했다. **그 가정이 깨졌다**:
   * `react-native-edge-to-edge` 를 켜면 창이 더 이상 리사이즈되지 않아
   * (라이브러리 README 가 명시: "edge-to-edge disrupts adjustResize")
   * 입력바가 안 올라가고 키보드에 그대로 가렸다.
   *
   * useAnimatedKeyboard 는 WindowInsets 의 IME inset 을 직접 읽으므로
   * edge-to-edge 여부와 무관하게 정확하다. 값이 UI 스레드의 shared value 라
   * 리렌더 없이 따라 올라가는 것도 이득.
   */
  const keyboard = useAnimatedKeyboard({
    // 앱 전역이 edge-to-edge 라 두 바 모두 translucent 로 간주해야 inset 이 맞는다.
    isStatusBarTranslucentAndroid: true,
    isNavigationBarTranslucentAndroid: true,
  });
  /**
   * 입력바를 키보드 위로 올리고, 키보드가 없을 때는 바닥에서 조금 띄운다.
   *
   * 🔴 이 스타일은 `styles.container` **뒤에** 배열로 합쳐지므로 여기의
   *    paddingBottom 이 container 의 값을 덮어쓴다. 2026-09-02 에 웹 여백을
   *    container 에서 올렸다가 화면이 그대로여서 한참 헤맸다 — 여백은 여기서
   *    정해야 실제로 반영된다.
   *
   * 🔴 네이티브에서 종전 값이 `keyboard.height.value` 였다. 키보드가 없으면
   *    그게 0 이라 **여백이 통째로 사라져 입력창이 탭바에 딱 붙었다**
   *    (2026-09-03 LEAD 스크린샷). 키보드가 올라와 있을 때는 예전대로
   *    높이만큼만 올린다 — Build-76 의 "추가 여백 없이"가 그 상황을 말한 것이라,
   *    거기에 여백을 더하면 입력창이 키보드에서 떠 보인다.
   */
  // 🔴 Android 의 useAnimatedKeyboard 는 다른 창(날짜 창 등)이 덮으면서 자판이 한 번에 닫히면 높이를 0 으로 돌리지 못한다
  //    → 입력바가 화면 중간에 떠 있었다(12-21). 자판이 정말 떠 있는지는 OS 이벤트로 따로 본다.
  const androidKeyboardClosed = useAndroidKeyboardInset(false) === 0 && Platform.OS === 'android';
  const keyboardLift = useAnimatedStyle(() => {
    if (Platform.OS === 'web') return { paddingBottom: WEB_INPUT_BOTTOM_GAP };
    const h = androidKeyboardClosed ? 0 : keyboard.height.value;
    return { paddingBottom: h > 0 ? h : NATIVE_INPUT_BOTTOM_GAP };
  }, [androidKeyboardClosed]);
  const inputRef = useRef<TextInput>(null);

  // 2026-08-05 — StartGuideCard "첫 일정 등록" 단계가 nlFocusStore 로 포커스를
  // 요청하면 실제 입력바에 커서를 준다 (카드와 입력바는 서로 다른 서브트리라
  // ref 전달 대신 스토어 브릿지 사용). requestId 는 단조증가 카운터.
  const nlFocusRequestId = useNLFocusStore((s) => s.requestId);
  useEffect(() => {
    if (nlFocusRequestId > 0) inputRef.current?.focus();
  }, [nlFocusRequestId]);

  // ── Voice recognition setup ─────────────────────────────────────────────────

  useEffect(() => {
    Voice.onSpeechResults = (e: SpeechResultsEvent) => {
      const recognized = e.value?.[0] ?? '';
      if (!recognized) return;
      // v1.1 Phase 1: STT final 결과를 즉시 setText 한 뒤, nlParser 의 결과가
      // 'low' 일 때만 비동기로 AI 후보정을 돌린다. 응답이 도착하면 더 자연
      // 스러운 문장으로 swap, 대안이 있으면 chip 영역에 노출. 응답 실패는
      // silent — 사용자는 원본 transcript 그대로 send 할 수 있다.
      setDraftText(recognized);
      setVoiceAlternatives([]);
      refineVoice(recognized).then((res) => {
        if (!res || !res.aiUsed) return;
        if (res.best && res.best !== recognized) setDraftText(res.best);
        if (res.alternatives.length > 0) setVoiceAlternatives(res.alternatives);
      });
    };

    Voice.onSpeechError = (e: SpeechErrorEvent) => {
      setIsListening(false);
      // 직접 멈춘 것(aborted)은 알릴 일이 아니다
      if (e.error?.code !== 'aborted') showNotice(t('nl.voice_error'));
    };

    Voice.onSpeechEnd = () => {
      setIsListening(false);
    };

    return () => {
      Voice.destroy().then(Voice.removeAllListeners).catch(() => {});
    };
  }, [refineVoice, showNotice, t]);

  const handleVoiceToggle = useCallback(async () => {
    if (isListening) {
      await Voice.stop();
      setIsListening(false);
      return;
    }
    try {
      setDraftText('');
      await Voice.start(SPEECH_LOCALE[(i18n.language ?? 'ko').slice(0, 2)] ?? 'ko-KR');
      setIsListening(true);
    } catch {
      Alert.alert(t('common.error'), t('nl.voice_error'));
    }
  }, [isListening, t, i18n.language]);

  // ── 사진 첨부 (Vision NL) ────────────────────────────────────────────────────

  /**
   * 웹 입력창 높이를 내용에 맞춘다.
   *
   * RN Web 은 multiline TextInput 을 textarea 로 렌더하는데, textarea 는 내용이
   * 늘어도 높이가 그대로다(2026-09-08 웹 점검에서 40px 고정 실측).
   *
   * 🔴 높이를 React state 로 주면 안 된다 — 매 렌더 React 가 그 값을 덮어써
   *    우리가 잰 값과 싸운다(style.height 는 80px 인데 실제는 40px 로 남았다).
   *    그래서 style 에는 height 를 두지 않고 **DOM 인라인만** 조정한다.
   * 🔑 auto 로 잠깐 풀어야 줄어들 때도 정확히 측정된다(웹 표준 패턴).
   * ⚠️ 네이티브는 손대지 않는다 — 이미 스스로 잘 자란다.
   */
  const resizeWebInput = useCallback(() => {
    if (Platform.OS !== 'web') return;
    const node = inputRef.current as unknown as HTMLTextAreaElement | null;
    if (!node || typeof node.scrollHeight !== 'number') return;
    node.style.height = 'auto';
    const next = Math.min(INPUT_MAX_HEIGHT, Math.max(INPUT_MIN_HEIGHT, node.scrollHeight));
    node.style.height = next + 'px';
    node.style.overflowY = node.scrollHeight > INPUT_MAX_HEIGHT ? 'auto' : 'hidden';
  }, []);

  /**
   * 2026-09-13 — 높이 맞춤을 **입력 핸들러가 아니라 값 변화**에 건다.
   *
   * LEAD 스크린샷: "플레이스홀더가 가운데 있어야지 위에 붙어있잖아".
   * 예전엔 사용자가 타이핑할 때(onChangeText)만 높이를 맞춰서,
   *  - 처음 그릴 때 textarea 가 **기본 2줄 높이**(56px 실측 = 20×2 + 여백 16)로 남아
   *    한 줄 placeholder 가 위에 붙었고,
   *  - 전송 후 비우기·초안 복원·음성 입력처럼 **코드가 값을 바꾸는 8곳**에서도 높이가 안 따라왔다.
   * 값이 바뀔 때마다(첫 렌더 포함) 맞추면 경로를 하나도 빠뜨리지 않는다.
   * 🔑 useLayoutEffect — 그리기 **전에** 돌아서 2줄 높이가 한 프레임 비치는 깜빡임이 없다.
   */
  useLayoutEffect(() => {
    resizeWebInput();
  }, [text, resizeWebInput]);

  /** 입력 변경 — 높이는 위 useLayoutEffect 가 값 변화에 맞춰 조정한다. */
  const handleChangeText = useCallback((t: string) => {
    setDraftText(t);
  }, []);

  const handleAttachImage = useCallback(async () => {
    if (inputState === 'loading') return;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (perm.status !== 'granted') {
      Alert.alert(t('common.error'), t('nl.attach_image_permission'));
      return;
    }
    // 이미 담은 장수를 빼고 남은 만큼만 고르게 한다. 0 이면 피커를 열지 않는다 —
    // 열어 놓고 고른 뒤에 거절하면 사용자가 한 일이 통째로 버려진다.
    const remaining = MAX_NL_IMAGES - attachedImages.length;
    if (remaining <= 0) {
      Alert.alert(
        t('nl.attach_image', { defaultValue: '사진 첨부' }),
        t('nl.attach_image_max', { max: MAX_NL_IMAGES }),
      );
      return;
    }

    // 줄이기는 shrinkForAi 가 한 번만 한다(고르기 창은 크기를 줄여 주지 않는다 — 원본 10장이면 요청 한도를 넘는다)
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes:              ImagePicker.MediaTypeOptions.Images,
      quality:                 1,
      allowsEditing:           false,
      allowsMultipleSelection: true,
      // selectionLimit 은 OS 피커가 직접 강제한다(iOS 14+ / Android 13+).
      // 그 아래 버전은 무시될 수 있어 아래 slice 로 한 번 더 자른다.
      selectionLimit:          remaining,
    });
    if (result.canceled) return;

    // 한 장씩 줄인다 — 한꺼번에 하면 큰 사진 10장이 메모리에 같이 올라간다
    const picked: NLAttachedImage[] = [];
    const chosen = result.assets.slice(0, remaining);
    for (const asset of chosen) {
      const image = await shrinkForAi(asset);
      if (image) picked.push(image);
    }
    if (picked.length < chosen.length) showNotice(t('couple.err_unknown'));
    if (picked.length === 0) return;

    setDraftImages((prev) => [...prev, ...picked]);
  }, [inputState, t, attachedImages.length, showNotice]);

  /** 미리보기에서 사진 한 장 제거 (인덱스 기준 — 같은 사진을 두 번 골랐을 수 있다). */
  const handleRemoveImage = useCallback((index: number) => {
    setDraftImages((prev) => prev.filter((_, i) => i !== index));
  }, []);

  // ── Parse submission ────────────────────────────────────────────────────────

  const handleSubmit = useCallback(async () => {
    const trimmed = text.trim();
    // image 첨부 시엔 text 가 비어도 허용. text-only 면 빈 입력 차단.
    const hasImages = attachedImages.length > 0;
    if (!hasImages && !trimmed) return;
    if (inputState === 'loading') return;

    // 게스트: AI 입력은 계정 필요 — 로그인 유도 시트로 안내하고 처리 중단.
    if (!useAuthStore.getState().isAuthenticated) {
      useLoginPromptStore.getState().open('nl_input');
      return;
    }

    Keyboard.dismiss();

    // 삭제/취소/수정 의도는 이 입력창이 처리하지 않는다(새 일정 만들기 전용).
    // 예전엔 AI 비서(/chat)로 넘겼지만 2.0(LEAD 12-21 «AI 비서 뺌»)에서 비서가 없어져
    // «일정을 눌러 고쳐요» 한 줄만 보여 준다. 쓴 글은 지우지 않는다(바로 고쳐 쓸 수 있게).
    // (createEvent 와 달리 단일 미리보기 흐름으로 지우기·고치기를 처리하면 위험하다.)
    const intentRe = /(삭제|취소|지워|없애|제거|delete|cancel|remove)|(?:바꿔|수정|변경|옮겨|미뤄)/;
    if (!hasImages && intentRe.test(trimmed)) {
      showNotice(t('nl.edit_by_tap'));
      return;
    }

    // TASK-505: Check subscription AI limit before calling the Edge Function.
    // The local parser is always free; only the AI fallback is gated.
    // We check the limit here (pre-parse) to avoid a wasted local parse call
    // when we know AI will be needed. After parsing, if source === 'ai',
    // we consume one unit from the daily quota.
    // TASK-1403: canUseAI() now returns a richer object. When the check
    // fails with 'no-credit' we open the QuotaExceededSheet (TASK-1404) so
    // the user can watch an ad or upgrade instead of a hard paywall redirect.
    let gate = canUseAI();
    if (!gate.allowed) {
      // 광고를 보고 받은 횟수가 늦게 들어왔을 수 있다 → 막기 전에 서버 값을 한 번 확인한다
      await useSubscriptionStore.getState().refreshCredits();
      gate = canUseAI();
    }
    if (!gate.allowed) {
      setQuotaSheetVisible(true);
      return;
    }

    setInputState('loading');
    setNotice('');
    backgroundedDuringRequest.current = false;

    // image 첨부 흐름: multi-splitter 우회 (single 결과). server vision quota
    // 적용 + 비용 모니터링은 server-side. text-only 흐름은 기존 multi 그대로.
    // v1.4.11 — 사진은 여러 장을 한 번에 보내고 결과도 여러 건 받는다
    // (시간표 스크린샷 한 장에서 일정이 여러 개 나오는 경우 포함).
    /**
     * 🔑 요청 실행을 store 에 맡긴다. 이 컴포넌트가 언마운트돼도(탭 이동 등)
     *    요청은 끝까지 진행되고 결과가 store 에 남는다.
     *    실패하면 store 가 초안(텍스트·사진)을 지우지 않으므로 그대로 재시도할 수 있다.
     */
    const results = (await submitDraft()) ?? [];
    if (results.length === 0) {
      // store 가 에러 메시지를 갖고 있다 — 사유를 그대로 보여 준다.
      const storeError = useNLRequestStore.getState().errorMessage;
      showNotice(storeError || t('couple.err_unknown'));
      setInputState('idle');
      useNLRequestStore.getState().clearError();
      return;
    }

    // text-only AI 호출 시 클라 카운트 차감. image 흐름은 server quota 라 skip.
    if (!hasImages && results.some((r) => r.source === 'ai' && !r.error)) {
      void consumeAI();
    }

    // Build-101 — Vision NL 의 noEventFound: AI 가 이미지에서 일정 못 찾음.
    // 사용자에게 명시적 prompt — 다시 시도 / 직접 입력 / 취소.
    const noEventResult = results.find((r) => r.noEventFound);
    if (noEventResult && results.length === 1) {
      setInputState('idle');
      Alert.alert(
        t('nl.no_event_title'),
        t('nl.no_event_body'),
        [
          { text: t('common.cancel'), style: 'cancel' },
          { text: t('nl.attach_image'), onPress: () => { void handleAttachImage(); } },
          { text: t('nl.no_event_manual'), onPress: () => router.push('/event/create') },
        ],
      );
      return;
    }

    // AI daily limit exceeded — show snackbar (only when ALL results
    // are low+errored; partial-success multi still proceeds).
    const firstError = results.find((r) => r.error && r.confidence === 'low');
    if (firstError && results.length === 1) {
      // 앱을 벗어나 있는 동안 OS 가 요청을 끊은 경우 — 원인을 그대로 알려 준다.
      // 입력 텍스트와 첨부 사진은 지우지 않으므로 바로 다시 보내면 된다.
      showNotice(backgroundedDuringRequest.current ? t('nl.interrupted') : (firstError.error ?? ''));
      setInputState('idle');
      return;
    }

    // 단일 결과인데 confidence 가 high 가 아니거나 핵심 필드(title/startAt)가 모호하면
    // 미리보기 대신 «읽은 만큼 채운» 일정 만들기 화면을 연다 — 거기서 제목·시간을 바로 고친다.
    // (예전 v1.2.8 은 AI 비서(/chat)로 넘겨 대화로 조율했다 → 2.0 에서 비서를 뺌, LEAD 12-21)
    const head = results[0];
    if (results.length === 1 && head && shouldHandoffToAssistant(head)) {
      setInputState('idle');
      setDraftText('');
      if (hasImages) setDraftImages(() => []);
      router.push({
        pathname: '/event/create',
        params: buildPrefillParams(head),
      });
      return;
    }

    // 그 외: 미리보기 → 사용자 확인.
    if (results.length > 1) {
      // 여러 건이면 리스트에서 한 번에. (1건은 반복종료일을 고를 수 있는
      // ConfirmModal 이 더 낫다.)
      setMultiResults(results);
      setInputState('preview');
      if (hasImages) setDraftImages(() => []);
      return;
    }
    const [first, ...tail] = results;
    setParseResult(first ?? null);
    setPendingResults(tail);
    setInputState('preview');
    if (hasImages) setDraftImages(() => []);
  }, [text, inputState, canUseAI, consumeAI, attachedImages, t, router, handleAttachImage, showNotice]);

  /**
   * Returns true when [startAt, endAt) overlaps any existing event on
   * the same date. Used to surface a warning toast before persisting so
   * a user accidentally double-booking can confirm or cancel.
   */
  const hasConflict = useCallback((startAt: Date, endAt: Date): EventSummary | null => {
    const dayKey = `${startAt.getFullYear()}-${String(startAt.getMonth()+1).padStart(2,'0')}-${String(startAt.getDate()).padStart(2,'0')}`;
    const dayEvents = eventsByDate[dayKey] ?? [];
    const startMs = startAt.getTime();
    const endMs   = endAt.getTime();
    for (const e of dayEvents) {
      if (e.allDay) continue;
      const es = e.startAt.getTime();
      const ee = e.endAt.getTime();
      // Half-open overlap test: [s,e) ∩ [es,ee) ≠ ∅
      if (startMs < ee && es < endMs) return e;
    }
    return null;
  }, [eventsByDate]);

  /**
   * v1.4.12 — 리스트에서 체크한 일정들을 **한 번에** 등록한다.
   *
   * 🔑 순차로 만들고 **성공/실패를 각각 센다.** 하나가 실패해도 멈추지 않는다 —
   *    30건 중 1건이 깨졌다고 나머지 29건을 버리면 사용자가 다시 다 해야 한다.
   * 🔑 낙관적 반영(upsertEvent)도 건건이 해서 캘린더가 바로 채워진다.
   */
  const handleConfirmOne = useCallback(async (r: NLParseResult): Promise<boolean> => {
    try {
      const created = await createEvent(buildCreateInput(r, {
        fallbackTitle: text.trim(),
        untitledLabel: t('event.untitled'),
        coupleSpaceId,
      }));
      if (!created) return false;
      // 낙관적 반영 — 시트가 닫히기 전에 캘린더/홈이 이미 채워져 있게.
      upsertEvent({
        id: created.id,
        title: created.title,
        startAt: created.startAt,
        endAt: created.endAt,
        allDay: created.allDay,
        color: created.color ?? colors.primary,
        isOwn: true,
      });
      return true;
    } catch (err) {
      void logError({ context: 'nl.confirm-multi', error: err });
      return false;
    }
  }, [text, t, upsertEvent, colors.primary, coupleSpaceId]);

  /** 일괄 등록이 끝난 뒤 정리 + 결과 요약. */
  const handleMultiFinished = useCallback(({ ok, failed }: { ok: number; failed: number }) => {
    setMultiResults([]);
    setDraftText('');
    setInputState('idle');
    onEventCreated?.();

    // 실패가 섞였으면 숨기지 않는다 — 몇 건이 안 들어갔는지 그대로 알린다.
    if (failed > 0) {
      showNotice(t('nl.multi_result', { ok, failed }));
    }
  }, [onEventCreated, showNotice, t]);

  // ── Confirm: create event and close (or advance queue) ────────────────────

  const handleConfirm = useCallback(async (repeatUntil: Date | null) => {
    if (!parseResult) return;
    // v1.2.9 — 더블탭/중복 트리거 방지. 이미 saving 진행 중이면 무시.
    // (DB 에 같은 일정 2개 row 가 0.7s 간격으로 들어가던 회귀 원인.)
    if (inputState === 'loading') return;
    setInputState('loading');

    const createInput = buildCreateInput(parseResult, {
      repeatUntil,
      fallbackTitle: text.trim(),
      untitledLabel: t('event.untitled'),
      coupleSpaceId,
    });

    // Build-51 — 겹치면 막지 않고 알리기만 한다(LEAD 결정: 겹친 일정도 나란히 볼 수 있다).
    const conflict = !createInput.allDay ? hasConflict(createInput.startAt, createInput.endAt) : null;

    try {
      const created = await withWait(() => createEvent(createInput));

      if (created) {
        upsertEvent({
          id: created.id,
          title: created.title,
          startAt: created.startAt,
          endAt: created.endAt,
          allDay: created.allDay,
          color: created.color ?? colors.primary,
          isOwn: true,
        });
      }

      // Surface conflict toast AFTER the optimistic create so the chip
      // is already visible — the user can see what overlapped and
      // choose to delete via long-press if needed.
      if (conflict) {
        showNotice(t('nl.conflict_with', { title: conflict.title }));
      }

      // If there are queued events from a multi-event input, advance to
      // the next one instead of clearing the bar.
      if (pendingResults.length > 0) {
        const [next, ...rest] = pendingResults;
        setParseResult(next ?? null);
        setPendingResults(rest);
        // v1.2.9 — handleConfirm 시작 시 setInputState('loading') 했으니
        // 큐 advance 케이스는 'preview' 로 명시 복귀 (안 그러면 모달이 사라짐).
        setInputState('preview');
        onEventCreated?.();
        return;
      }

      // No more queued events — fully reset.
      setDraftText('');
      setParseResult(null);
      setPendingResults([]);
      setInputState('idle');
      onEventCreated?.();
    } catch (err) {
      void logError({ context: 'nl.confirm', error: err });
      console.error('[NLInputBar] handleConfirm failed:', err);
      showNotice(t('nl.save_failed'));
      setInputState('idle');
    }
  }, [parseResult, pendingResults, text, upsertEvent, onEventCreated, colors.primary, t, hasConflict, inputState, coupleSpaceId, showNotice]);

  // ── Edit: navigate to /event/create with pre-fill ──────────────────────────

  const handleEdit = useCallback(() => {
    if (!parseResult) return;

    const params = buildPrefillParams(parseResult);
    setParseResult(null);
    setPendingResults([]);   // navigating to /event/create cancels the rest of the queue
    setInputState('idle');
    setDraftText('');

    router.push({
      pathname: '/event/create',
      params,
    });
  }, [parseResult, router]);

  // ── Dismiss preview without acting ─────────────────────────────────────────

  const handleDismiss = useCallback(() => {
    // If a multi-event queue is in progress, dismiss only the current
    // event and advance to the next one. This lets the user skip events
    // they didn't actually want from a comma-enumerated input.
    if (pendingResults.length > 0) {
      const [next, ...rest] = pendingResults;
      setParseResult(next ?? null);
      setPendingResults(rest);
      return;
    }
    setParseResult(null);
    setInputState('idle');
    // v1.2.9 — LEAD: "미리보기에서 나가도 텍스트 클리어".
    // (이전엔 재제출 편의를 위해 유지했으나 사용자 피드백상 클리어가 더 자연스러움.)
    setDraftText('');
  }, [pendingResults]);

  // ── Render ──────────────────────────────────────────────────────────────────

  return (
    /**
     * keyboardLift 가 IME inset 높이만큼 paddingBottom 을 주어 입력바를 키보드
     * 위로 올린다. 웹은 브라우저가 알아서 처리하므로 0.
     */
    <Animated.View style={[styles.container, keyboardLift]}>
      <View style={styles.column}>
      {/* Suggestion chips removed (2026-06-28) — quick-add moved to the AI
          assistant empty state (QuickAddSuggestions). The chip/chipsRow styles
          below are still used by the STT voiceAlternatives block. */}

      {/* Error snackbar */}
      {notice ? (
        <View style={styles.snackbar} accessibilityRole="alert">
          <Ionicons name="information-circle-outline" size={14} color={colors.textInverse} />
          <Text style={styles.snackbarText} numberOfLines={2}>{notice}</Text>
        </View>
      ) : null}

      {/* v1.1 Phase 1 — STT 후보정 대안이 있을 때만 노출.
          탭하면 그 후보로 텍스트 swap + chip 닫기. */}
      {voiceAlternatives.length > 0 && inputState !== 'loading' && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="always"
          contentContainerStyle={styles.chipsRow}
        >
          {voiceAlternatives.map((alt, i) => (
            <Pressable
              key={`alt-${i}`}
              style={styles.chip}
              onPress={() => {
                setDraftText(alt);
                setVoiceAlternatives([]);
                inputRef.current?.focus();
              }}
            >
              <Text style={styles.chipText}>{alt}</Text>
            </Pressable>
          ))}
        </ScrollView>
      )}

      {/* Free banner ad (LEAD 2026-05-03 — "기본 버전은 자연어 입력바
          하단에 배너, 프로는 안나오게"). 컴포넌트 자체에 isPro 가드가
          있어 Pro 면 null 반환. SDK 미설치/web 도 null 이라 안전. */}
      <FreeBannerAd style={styles.adWrap} />

      {/*
        첨부된 사진 미리보기 (Vision NL).
        v1.4.11 — 최대 10장이라 가로 스크롤 스트립으로 바꿨다. 줄바꿈으로 쌓으면
        입력바가 화면 절반까지 밀려 올라온다.
        키는 uri 가 아니라 index 를 섞는다 — 같은 사진을 두 번 고를 수 있어
        uri 만으로는 유일하지 않다.
      */}
      {attachedImages.length > 0 && (
        <View style={styles.attachmentRow}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.attachmentScroll}
            keyboardShouldPersistTaps="handled"
          >
            {attachedImages.map((img, i) => (
              <View key={`${img.uri}-${i}`} style={styles.attachmentItem}>
                <Image source={{ uri: img.uri }} style={styles.attachmentThumb} />
                <Pressable
                  onPress={() => handleRemoveImage(i)}
                  hitSlop={8}
                  style={styles.attachmentRemove}
                  accessibilityRole="button"
                  accessibilityLabel={`${t('nl.remove_image')} ${i + 1}`}
                >
                  <Ionicons name="close-circle" size={18} color={colors.textPrimary} />
                </Pressable>
              </View>
            ))}
          </ScrollView>
          <Text style={styles.attachmentLabel} numberOfLines={1}>
            {attachedImages.length}/{MAX_NL_IMAGES}
          </Text>
        </View>
      )}

      {/* Input row */}
      <View style={styles.inputRow}>
        {/* 사진 첨부 버튼 (Vision NL) */}
        <Pressable
          style={styles.micButton}
          onPress={handleAttachImage}
          disabled={inputState === 'loading'}
          accessibilityRole="button"
          accessibilityLabel={t('nl.attach_image')}
          testID="nl-button-attach-image"
        >
          <Ionicons
            name="image-outline"
            size={18}
            color={colors.textSecondary}
          />
        </Pressable>

        {/* Microphone button */}
        <Pressable
          style={[styles.micButton, isListening && styles.micButtonActive]}
          onPress={handleVoiceToggle}
          disabled={inputState === 'loading'}
          accessibilityRole="button"
          accessibilityLabel={isListening ? t('nl.voice_stop') : t('nl.voice_start')}
        >
          <Ionicons
            name={isListening ? 'mic' : 'mic-outline'}
            size={18}
            color={isListening ? colors.error : colors.textSecondary}
          />
        </Pressable>

        <TextInput
          ref={inputRef}
          style={styles.input}

          value={text}
          onChangeText={handleChangeText}
          // 2026-09-13 LEAD: "말하듯 입력하세요" → "일정을 등록하세요".
          // 🔑 공용 nl.placeholder 는 노트 편집기·할 일 시트 등 5곳이 같이 쓴다 —
          //    거기에 "일정을 등록하세요" 가 뜨면 틀린 안내가 되므로 입력바 전용 키를 쓴다.
          placeholder={isListening ? t('nl.listening') : t('nl.inputBarPlaceholder')}
          placeholderTextColor={isListening ? colors.error : colors.textTertiary}
          editable={inputState !== 'loading'}
          /*
           * v1.4.11 — 한 줄 고정이라 긴 문장이 옆으로 흘러 앞부분이 안 보였다
           * (LEAD 스크린샷: "줄바꿈될때 짤려 칸이 커져야지").
           * multiline 으로 바꿔 내용만큼 칸이 커지고, maxHeight 까지만 자란 뒤
           * 그 안에서 스크롤한다 — 안 그러면 긴 입력이 화면을 절반까지 밀어 올린다.
           *
           * ⚠️ multiline 이면 엔터가 **전송이 아니라 줄바꿈**이 되므로
           *    returnKeyType="send" / onSubmitEditing 은 뺐다. 전송은 보내기 버튼.
           */
          multiline
          maxLength={200}
          /*
           * 2026-09-13 — 웹은 rows=1. RN Web 0.21 은 rows 를 안 주면 textarea 에 아무 값도
           * 안 넣어 **브라우저 기본 2줄**이 되고, 비어 있어도 높이가 56px(20×2+여백)로 잡혀
           * 한 줄 placeholder 가 위에 붙었다(실측). 1줄에서 시작해 내용만큼 자라게 한다.
           * ⚠️ 네이티브에는 주지 않는다 — Android 의 rows 는 줄 수를 **고정**해 자라지 않게 만든다.
           */
          {...(Platform.OS === 'web' ? { rows: 1 } : {})}
        />

        <Pressable
          style={[
            styles.sendButton,
            ((!text.trim() && attachedImages.length === 0) || inputState === 'loading') && styles.sendButtonDisabled,
          ]}
          onPress={handleSubmit}
          disabled={(!text.trim() && attachedImages.length === 0) || inputState === 'loading'}
          accessibilityRole="button"
          accessibilityLabel={t('common.a11y_parse_event')}
        >
          {inputState === 'loading' ? (
            <ActivityIndicator size="small" color={colors.textInverse} />
          ) : (
            <Ionicons name="send" size={16} color={colors.textInverse} />
          )}
        </Pressable>
      </View>

      </View>

      {/*
        v1.4.12 — 결과가 여러 건이면 리스트에서 한 번에 등록한다.
        (1건이면 아래 ConfirmModal — 반복종료일을 고를 수 있다.)
      */}
      {multiResults.length > 1 && (
        <MultiEventConfirmSheet
          visible={inputState === 'preview'}
          results={multiResults}
          onConfirmOne={handleConfirmOne}
          onFinished={handleMultiFinished}
          onCancel={() => { setMultiResults([]); setInputState('idle'); }}
        />
      )}

      {/* Confirm modal — shown when parse result is ready */}
      {parseResult && (
        <ConfirmModal
          visible={inputState === 'preview'}
          result={parseResult}
          onConfirm={handleConfirm}
          onEdit={handleEdit}
          onDismiss={handleDismiss}
        />
      )}

      {/*
       * Quota-exceeded bottom sheet (Sprint 14 TASK-1404). Replaces the
       * previous hard paywall redirect so free users can choose to watch
       * a rewarded ad to earn credits.
       */}
      <QuotaExceededSheet
        visible={quotaSheetVisible}
        onClose={() => setQuotaSheetVisible(false)}
        onRewardEarned={() => {
          // The earned credit is now on the server; user can retry submit.
        }}
      />
    </Animated.View>
  );
}

// ─── Styles ───────────────────────────────────────────────────────────────────

/**
 * Dynamic styles factory — receives current theme color tokens.
 * Must be called inside the component to react to theme changes.
 *
 * @param colors - Active theme color tokens from useColors()
 */
function makeStyles(colors: ReturnType<typeof useColors>) {
  return StyleSheet.create({
  container: {
    paddingHorizontal: spacing[4],
    // Symmetric vertical padding around the input row.
    paddingTop:    spacing[3],
    // ⚠️ 여기 paddingBottom 은 keyboardLift 가 덮어쓴다(스타일 배열 뒤쪽).
    //    실제로 적용되는 값은 WEB_INPUT_BOTTOM_GAP / keyboard.height 다.
    paddingBottom: spacing[3],
    // No marginBottom — tab bar's own paddingBottom (insets.bottom) already
    // clears the home indicator. User feedback Build 44 (real device):
    // "텍스트필드 좀더 낮춰야" → drop the extra gap entirely so the chip
    // sits right above the tab bar.
    backgroundColor: colors.background,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  // 넓은 화면(태블릿·웹)에서는 달력과 같은 폭으로 가운데 — 한 줄짜리 입력창이 화면 끝까지 늘어나지 않게
  column: {
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
    // Build-102 — chip ↔ input row 간격 축소 (이전 spacing[2]).
    gap: spacing[1],
  },
  // Free 배너 wrapper. ads/FreeBannerAd 가 자체적으로 isPro 가드를 하므로
  // 여기 스타일은 항상 적용되더라도 Pro 사용자는 자식이 null 이라 보이지
  // 않는다. 입력바와 분리되도록 작은 위쪽 마진만 둔다.
  attachmentRow: {
    flexDirection:    'row',
    // 스트립이 폭을 다 먹지 않도록 — 오른쪽 장수 라벨 자리를 남긴다.
    alignItems:       'center',
    gap:              spacing[2],
    paddingVertical:  spacing[2],
    paddingHorizontal: spacing[3],
    backgroundColor:  colors.surface,
    borderRadius:     radius.lg,
    marginBottom:     spacing[2],
  },
  /** 썸네일 가로 스트립. 최대 10장이라 wrap 대신 스크롤한다. */
  attachmentScroll: {
    gap:           spacing[2],
    paddingRight:  spacing[1],
    // 삭제 버튼이 썸네일 위로 튀어나오므로 잘리지 않게 위쪽 여백을 준다.
    paddingTop:    4,
  },
  attachmentItem: {
    position: 'relative',
  },
  attachmentThumb: {
    width:        40,
    height:       40,
    borderRadius: 6,
  },
  attachmentRemove: {
    position: 'absolute',
    top:      -4,
    right:    -4,
    borderRadius: 9,
    backgroundColor: colors.surface,
  },
  attachmentLabel: {
    ...textStyles.caption,
    color: colors.textSecondary,
  },
  adWrap: {
    alignItems: 'center',
    minHeight: 0,
  },
  inputRow: {
    flexDirection: 'row',
    // v1.4.12 — LEAD: 여러 줄이어도 좌우 아이콘은 **입력창 세로 가운데**에.
    // (v1.4.11 에 flex-end 로 뒀더니 아이콘이 바닥에 처져 보였다.)
    alignItems: 'center',
    gap: spacing[2],
    backgroundColor: colors.surface,
    borderRadius: radius.full,
    borderWidth: 1,
    borderColor: colors.border,
    paddingLeft: spacing[4],
    paddingRight: spacing[1],
    paddingVertical: spacing[1],
  },
  input: {
    flex: 1,
    ...(textStyles.body as object),
    color: colors.textPrimary,
    // v1.2.9 — LEAD 보고: 타이핑 시 글자가 아래로 치우침. paddingVertical
    // 이 lineHeight 보다 작아서 텍스트가 하단 정렬됨. padding 제거 +
    // textAlignVertical='center' 로 수직 가운데 정렬 (Android 영향).
    // v1.4.11 — multiline 이 되면서 'center' 는 두 줄째가 위로 뜨게 만든다.
    // 여러 줄에서는 위에서부터 채워야 자연스럽다(Android 영향).
    textAlignVertical: 'top',
    minHeight: INPUT_MIN_HEIGHT,
    /**
     * 최대 4줄까지만 자라고 그 뒤로는 안에서 스크롤한다.
     * 제한이 없으면 긴 입력이 입력바를 화면 절반까지 밀어 올린다.
     */
    maxHeight: INPUT_MAX_HEIGHT,
    lineHeight: 20,
    includeFontPadding: false,
    // multiline 은 iOS 에서 기본 안쪽 여백이 있어 좌우가 어긋난다 — 0 으로 맞춘다.
    //
    // 2026-09-13 — 웹도 같은 8px 을 준다. LEAD 스크린샷: "플레이스홀더가 가운데 있어야지 위에 붙어있잖아".
    // 웹의 multiline 은 <textarea> 라 글자를 **항상 위에서부터** 채우고 textAlignVertical 을 무시한다.
    // 여백 0 이면 minHeight 36 안에서 한 줄(lineHeight 20)이 위에 붙고 아래 16px 이 빈다.
    // 8 + 20 + 8 = 36 이라 한 줄이 정확히 가운데 오고, 여러 줄로 자랄 때도 위아래 여백이 대칭이다.
    // (웹 자동 높이 조정의 scrollHeight 는 padding 을 포함하므로 한 줄일 때 36 그대로다.)
    // 2026-12-21 — Android 도 같다: 여백이 없으면 한 줄이 위로 붙는 것을 Android 16 에서 확인했다.
    paddingTop: 8,
    paddingBottom: 8,
  },
  micButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  micButtonActive: {
    backgroundColor: colors.primaryLight,
  },
  sendButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendButtonDisabled: {
    backgroundColor: colors.textTertiary,
  },
  snackbar: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing[2],
    backgroundColor: colors.textSecondary,
    borderRadius: radius.md,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[2],
  },
  snackbarText: {
    ...(textStyles.bodySm as object),
    color: colors.textInverse,
    flex: 1,
  },
  chipsRow: {
    flexDirection: 'row',
    gap: spacing[2],
    paddingHorizontal: spacing[1],
    // Build-102 — chip ScrollView 자체의 vertical padding 제거. container 의
    // gap 만으로 chip 과 input row 사이 간격을 결정해 시각적 공백 최소화.
    paddingVertical: 0,
  },
  chip: {
    backgroundColor: colors.primaryLight,
    borderRadius: radius.full,
    paddingHorizontal: spacing[3],
    paddingVertical: spacing[1.5],
  },
  chipText: {
    ...(textStyles.labelSm as object),
    color: colors.primary,
  },
  });
}
