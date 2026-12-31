/**
 * GuideScenes — 첫 안내의 다섯 장면. 무대(300×540) 한가운데 크레용 휴대폰이 있고, 손이 그 안에서 직접 해 보인다.
 *   phone → link → question → widget → draw (길이·멈춘 순간은 lib/guideMotion 의 GUIDE_SCENES)
 * 모든 자리는 장면 시계 t(ms)로만 정한다. 장면이 바뀌면 이 부품째 새로 끼운다(부르는 쪽의 key).
 */
import { type ComponentProps, type ReactNode } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { useTranslation } from 'react-i18next';
import { Ionicons } from '@expo/vector-icons';
import { Text } from '@/components/common/AppText';
import { HeartMark, LoveLetter, Seat } from '@/components/couple/CoupleArt';
import { PERK_FILL } from '@/components/couple/CrayonPerk';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { heartLine, phoneLine, seg, smooth, type GuideSceneKey } from '@/lib/guideMotion';
import { Hand, Pop, STAGE, Scribble, Trace, type HandPath } from './GuideArt';

type Clock = SharedValue<number>;
type IconName = ComponentProps<typeof Ionicons>['name'];

/** 휴대폰 자리 */
const PHONE = { x: 34, y: 14, w: 232, h: 512, r: 40 } as const;
const PHONE_LINE = phoneLine(PHONE.x, PHONE.y, PHONE.w, PHONE.h, PHONE.r);

/** 앱 아이콘 — 네 칸씩 세 줄 + 맨 아래 한 줄. 위젯이 놓이면 세 줄이 WIDGET_ROOM 만큼 내려간다 */
const ICONS: readonly IconName[] = [
  'musical-notes-outline', 'camera-outline', 'map-outline', 'cart-outline',
  'leaf-outline', 'book-outline', 'game-controller-outline', 'bicycle-outline',
  'film-outline', 'umbrella-outline', 'fitness-outline', 'paw-outline',
  'call-outline', 'mail-outline', 'chatbubble-outline', 'image-outline',
];
const ICON = { size: 40, left: 53, gap: 51.5, top: 78, row: 54, dock: 462 } as const;
const WIDGET_ROOM = 106;
/** 위젯이 놓이는 자리 */
const WIDGET = { x: 53, y: 78, w: 194, h: 92 } as const;

/** 장면 하나 */
export function GuideScene({ scene, t }: { scene: GuideSceneKey; t: Clock }) {
  switch (scene) {
    case 'phone': return <PhoneScene t={t} />;
    case 'link': return <LinkScene t={t} />;
    case 'question': return <QuestionScene t={t} />;
    case 'widget': return <WidgetScene t={t} />;
    case 'draw': return <DrawScene t={t} />;
  }
}

/** 다 그려진 휴대폰 — 안쪽 색만 장면마다 다르다 */
function Phone({ fill, children }: { fill: string; children?: ReactNode }) {
  return (
    <>
      <View style={[styles.phone, { backgroundColor: fill }]}>{children}</View>
      <Svg width={STAGE.w} height={STAGE.h} style={styles.abs}>
        <Path d={PHONE_LINE.d} stroke={CRAYON.ink} strokeWidth={4} strokeLinecap="round" strokeLinejoin="round" fill="none" />
      </Svg>
    </>
  );
}

// ─── 0 종이를 놓고 휴대폰을 그린다 ──────────────────────────────────────────────

const DRAW_FROM = 1300;
const DRAW_TO = 2700;
/** 손: 종이를 밀고 올라와 → 선을 따라 한 바퀴 */
const PHONE_HAND: HandPath = {
  at: [0, 900, ...PHONE_LINE.at.map((p) => DRAW_FROM + (DRAW_TO - DRAW_FROM) * p)],
  x: [190, 180, ...PHONE_LINE.xs],
  y: [560, 330, ...PHONE_LINE.ys],
  even: true,
};

function PhoneScene({ t }: { t: Clock }) {
  // 작고 누운 종이가 올라오며 바로 서고 커진다
  const paper = useAnimatedStyle(() => {
    const up = smooth(seg(t.value, 0, 900));
    const grow = smooth(seg(t.value, 700, 1300));
    return {
      transform: [
        { translateY: 420 * (1 - up) },
        { rotate: `${84 * (1 - grow)}deg` },
        { scale: 0.4 + 0.6 * grow },
      ],
    };
  });
  return (
    <>
      <Animated.View style={[styles.phone, styles.paper, paper]} />
      <Trace t={t} line={PHONE_LINE} from={DRAW_FROM} to={DRAW_TO} />
      <Hand t={t} path={PHONE_HAND} show={0} hide={2740} holding={CRAYON.inkSub} />
    </>
  );
}

// ─── 1 편지를 받은 사람이 들어와 둘이 된다 ───────────────────────────────────────

const SEAT = 78;
const LINK_HAND: HandPath = { at: [500, 1100, 1300, 1700], x: [230, 106, 106, 190], y: [480, 176, 176, 480] };

function LinkScene({ t }: { t: Clock }) {
  const { t: tr } = useTranslation();
  // 왼쪽 자리에서 오른쪽 빈자리로 둥글게 날아간다
  const letter = useAnimatedStyle(() => {
    const p = smooth(seg(t.value, 1300, 2150));
    return {
      opacity: seg(t.value, 1240, 1340) - seg(t.value, 2100, 2200),
      transform: [{ translateX: 90 * p }, { translateY: -96 * Math.sin(p * Math.PI) }, { rotate: `${-12 + 24 * p}deg` }, { scale: 0.7 + 0.3 * Math.sin(p * Math.PI) }],
    };
  });
  return (
    <>
      <Phone fill={CRAYON.card} />
      <Pop t={t} at={150} x={62} y={136} w={SEAT} h={SEAT}><Seat label={tr('couple.me')} size={SEAT} /></Pop>
      <Pop t={t} at={350} until={2150} x={160} y={136} w={SEAT} h={SEAT}><Seat label="?" empty size={SEAT} /></Pop>
      <Pop t={t} at={2150} x={160} y={136} w={SEAT} h={SEAT}><Seat label={tr('couple.q_partner_default')} color={CRAYON.sky} size={SEAT} /></Pop>
      <Animated.View style={[styles.letter, letter]}><LoveLetter width={58} /></Animated.View>
      <Pop t={t} at={2500} x={135} y={228} w={30} h={30}><HeartMark size={30} /></Pop>
      <Pop t={t} at={2800} x={50} y={268} w={200} h={80}>
        <Text style={styles.days} maxFontSizeMultiplier={1}>{tr('couple.day_count', { count: 1 })}</Text>
      </Pop>
      <Hand t={t} path={LINK_HAND} show={500} hide={1500} taps={[1200]} />
    </>
  );
}

// ─── 2 봉투를 누르면 질문, 두 사람의 답 ─────────────────────────────────────────

const QUESTION_HAND: HandPath = { at: [300, 900, 1100, 1500], x: [230, 152, 152, 220], y: [480, 240, 240, 480] };

function QuestionScene({ t }: { t: Clock }) {
  return (
    <>
      <Phone fill={CRAYON.card} />
      <Pop t={t} at={100} until={1050} x={90} y={186} w={120} h={84}><LoveLetter width={116} /></Pop>
      <Pop t={t} at={1150} x={56} y={76} w={188} h={104}>
        <View style={[styles.card, { width: 188, height: 104, gap: 10 }]}>
          <Text style={styles.ask} maxFontSizeMultiplier={1}>?</Text>
          <Scribble widths={[132, 84]} />
        </View>
      </Pop>
      <Pop t={t} at={1900} x={56} y={214} w={140} h={66}>
        <View style={[styles.bubble, { backgroundColor: CRAYON.butter, width: 140 }]}><Scribble widths={[100, 62]} /></View>
      </Pop>
      <Pop t={t} at={2600} x={104} y={302} w={140} h={66}>
        <View style={[styles.bubble, { backgroundColor: CRAYON.sky, width: 140 }]}><Scribble widths={[78, 104]} /></View>
      </Pop>
      <Pop t={t} at={3250} x={122} y={392} w={56} h={56}><HeartMark size={52} /></Pop>
      <Hand t={t} path={QUESTION_HAND} show={300} hide={1300} taps={[1000]} />
    </>
  );
}

// ─── 3 위젯 놓는 법 ────────────────────────────────────────────────────────────

/**
 * 폰마다 순서가 다르다.
 *   iPhone : 꾹 누르기 → 그림들이 흔들림 → 고치기 → 고르기 판의 + → 자리 잡음 → ✓
 *   Android: 꾹 누르기 → 작은 메뉴의 «위젯» → 고르기 판에서 위젯을 끌어다 놓기(✓ 없음)
 */
const ANDROID = Platform.OS === 'android';
/** 꾹 누르기 시작·끝 · 고치기(메뉴) 누름 · +(위젯) 누름 · 위젯이 자리 잡음 · ✓ 누름 */
const HOLD_FROM = 700;
const HOLD_TO = 1500;
const EDIT_AT = 2250;
const ADD_AT = 3350;
const LAND_AT = 3950;
const DONE_AT = 4950;
const WIDGET_HAND: HandPath = ANDROID ? {
  at: [100, 600, 1600, 2100, 2350, 3150, ADD_AT + 60, LAND_AT, 4300, 4700],
  x: [230, 150, 150, 150, 150, 150, 150, 150, 150, 240],
  // 위젯 한가운데를 잡고(316) 놓일 자리(124)까지 같은 빠르기로 데려간다
  y: [520, 330, 330, 264, 264, 316, 316, 124, 124, 480],
} : {
  at: [100, 600, 1600, 2100, 2350, 3150, 3450, 4650, 5050, 5500],
  x: [230, 150, 150, 74, 74, 150, 150, 226, 226, 240],
  y: [520, 330, 330, 54, 54, 446, 446, 54, 54, 480],
};

function WidgetScene({ t }: { t: Clock }) {
  // 꾹 누르는 동안 점점 커지는 고리
  const ring = useAnimatedStyle(() => {
    const p = seg(t.value, HOLD_FROM, HOLD_TO);
    return { opacity: p > 0 ? 1 - seg(t.value, HOLD_TO, HOLD_TO + 160) : 0, transform: [{ scale: 0.5 + 0.5 * p }] };
  });
  const sheet = useAnimatedStyle(() => ({
    transform: [{ translateY: 460 * (1 - smooth(seg(t.value, EDIT_AT + 60, EDIT_AT + 460)) + smooth(seg(t.value, ADD_AT + 60, ADD_AT + 460))) }],
  }));
  // 고른 위젯 — 고르기 판에서 떠올라 홈 화면 맨 위에 앉는다
  const widget = useAnimatedStyle(() => {
    const show = smooth(seg(t.value, EDIT_AT + 60, EDIT_AT + 460));
    const land = smooth(seg(t.value, ADD_AT + 60, LAND_AT));
    return {
      opacity: show,
      transform: [{ translateY: 460 * (1 - show) + 192 * (1 - land) }, { scale: 0.86 + 0.14 * land + 0.08 * Math.sin(land * Math.PI) }],
    };
  });
  return (
    <>
      <Phone fill={PERK_FILL.pink}>
        <HomeIcons t={t} shakeFrom={HOLD_TO} shakeTo={ANDROID ? HOLD_TO : DONE_AT} roomFrom={ADD_AT + 200} roomTo={LAND_AT} />
      </Phone>
      <Animated.View style={[styles.ring, ring]} />
      {ANDROID ? (
        <Pop t={t} at={HOLD_TO + 60} until={EDIT_AT + 60} x={92} y={240} w={116} h={46}>
          <View style={styles.menu}><Ionicons name="grid-outline" size={20} color={CRAYON.ink} /><Scribble widths={[54]} /></View>
        </Pop>
      ) : (
        <>
          <Pop t={t} at={HOLD_TO + 60} until={DONE_AT + 60} x={50} y={34} w={50} h={28}><Pill icon="pencil" /></Pop>
          <Pop t={t} at={LAND_AT} until={DONE_AT + 60} x={200} y={34} w={50} h={28}><Pill icon="checkmark" dark /></Pop>
        </>
      )}
      {/* 고르기 판은 휴대폰 안쪽에서만 보인다 */}
      <View style={styles.screen}>
        <Animated.View style={[styles.sheet, sheet]}>
          {!ANDROID && <View style={styles.add}><Ionicons name="add" size={26} color={CRAYON.onCoral} /></View>}
        </Animated.View>
        <Animated.View style={[styles.widgetSpot, widget]}><DaysWidget /></Animated.View>
      </View>
      <Hand t={t} path={WIDGET_HAND} show={100} hide={ANDROID ? 4400 : 5200} taps={ANDROID ? [EDIT_AT, ADD_AT] : [EDIT_AT, ADD_AT, DONE_AT]} />
    </>
  );
}

// ─── 4 그리면 상대 위젯에 뜬다 ──────────────────────────────────────────────────

const HEART = heartLine(150, 236, 112);
const HEART_FROM = 700;
const HEART_TO = 2100;
const SEND_AT = 2400;
const SEND_TO = 3200;
const DRAW_HAND: HandPath = {
  at: [100, ...HEART.at.map((p) => HEART_FROM + (HEART_TO - HEART_FROM) * p), 2500],
  x: [230, ...HEART.xs, 230],
  y: [500, ...HEART.ys, 500],
  even: true,
};

function DrawScene({ t }: { t: Clock }) {
  const { t: tr } = useTranslation();
  // 내 화면(종이) → 상대 휴대폰 바탕(하늘)
  const theirs = useAnimatedStyle(() => ({ opacity: smooth(seg(t.value, SEND_AT, SEND_AT + 400)) }));
  // 도화지 196 이 작은 위젯 92 로 줄며 왼쪽 위 칸에 앉는다
  const canvas = useAnimatedStyle(() => {
    const p = smooth(seg(t.value, SEND_AT, SEND_TO));
    return {
      transform: [
        { translateX: (WIDGET.x + 46 - 150) * p },
        { translateY: (WIDGET.y + 46 - 236) * p - 30 * Math.sin(p * Math.PI) },
        { scale: 1 - (1 - 92 / 196) * p },
      ],
    };
  });
  return (
    <>
      <Phone fill={CRAYON.card}>
        <Animated.View style={[styles.fill, { backgroundColor: PERK_FILL.sky }, theirs]}>
          <HomeIcons t={t} room />
        </Animated.View>
      </Phone>
      <Pop t={t} at={SEND_AT + 300} x={155} y={WIDGET.y} w={92} h={92}><DaysWidget small /></Pop>
      <Animated.View style={[styles.stage, styles.canvasPivot, canvas]}>
        <View style={styles.canvas} />
        <Trace t={t} line={HEART} from={HEART_FROM} to={HEART_TO} color={CRAYON.coral} width={9} />
      </Animated.View>
      <Pop t={t} at={SEND_TO + 100} x={75} y={366} w={150} h={78}>
        <Seat label={tr('couple.q_partner_default')} color={CRAYON.sky} size={76} />
      </Pop>
      <Pop t={t} at={SEND_TO + 350} x={186} y={356} w={26} h={26}><HeartMark size={26} /></Pop>
      <Hand t={t} path={DRAW_HAND} show={100} hide={2200} holding={CRAYON.coral} />
    </>
  );
}

// ─── 휴대폰 안 부품 ────────────────────────────────────────────────────────────

/**
 * 홈 화면 앱 그림들(휴대폰 안쪽 좌표).
 * @param shakeFrom,shakeTo - 이 사이에 흔들린다(고치는 중) · @param roomFrom,roomTo - 이 사이에 위젯 자리를 비켜 준다
 * @param room - 처음부터 비켜 있음
 */
function HomeIcons({ t, shakeFrom = 0, shakeTo = 0, roomFrom = 0, roomTo = 0, room = false }: {
  t: Clock; shakeFrom?: number; shakeTo?: number; roomFrom?: number; roomTo?: number; room?: boolean;
}) {
  const down = useAnimatedStyle(() => ({ transform: [{ translateY: WIDGET_ROOM * (room ? 1 : smooth(seg(t.value, roomFrom, roomTo))) }] }));
  // 두 묶음이 서로 반대로 기운다 — 그림마다 따로 움직이는 값을 두지 않아 가볍다
  const tilt = (sign: 1 | -1) => () => {
    'worklet';
    const on = t.value > shakeFrom && t.value < shakeTo ? 1 : 0;
    return { transform: [{ rotate: `${on * sign * 3 * Math.sin(t.value / 45)}deg` }] };
  };
  const even = useAnimatedStyle(tilt(1));
  const odd = useAnimatedStyle(tilt(-1));
  const cell = (name: IconName, i: number) => {
    const row = Math.floor(i / 4);
    return (
      <Animated.View
        key={name}
        style={[
          styles.icon,
          { left: ICON.left - PHONE.x + (i % 4) * ICON.gap, top: (row === 3 ? ICON.dock : ICON.top + row * ICON.row) - PHONE.y },
          (i + row) % 2 ? odd : even,
        ]}
      >
        <Ionicons name={name} size={21} color={CRAYON.inkSub} />
      </Animated.View>
    );
  };
  return (
    <>
      <Animated.View style={[styles.fill, down]}>{ICONS.slice(0, 12).map(cell)}</Animated.View>
      {ICONS.slice(12).map((name, i) => cell(name, i + 12))}
    </>
  );
}

/** 함께한 날 위젯 */
function DaysWidget({ small = false }: { small?: boolean }) {
  const { t } = useTranslation();
  return (
    <View style={[styles.card, { width: small ? 92 : WIDGET.w, height: WIDGET.h, gap: 2 }]}>
      <HeartMark size={small ? 18 : 22} />
      <Text style={small ? styles.daysTiny : styles.daysSmall} maxFontSizeMultiplier={1}>{t('couple.day_count', { count: 1 })}</Text>
    </View>
  );
}

/** 고치기·다 됐어요 알약 */
function Pill({ icon, dark = false }: { icon: IconName; dark?: boolean }) {
  return (
    <View style={[styles.pill, { backgroundColor: dark ? CRAYON.ink : CRAYON.card }]}>
      <Ionicons name={icon} size={16} color={dark ? CRAYON.card : CRAYON.ink} />
    </View>
  );
}

const styles = StyleSheet.create({
  abs: { position: 'absolute', left: 0, top: 0 },
  fill: { ...StyleSheet.absoluteFillObject },
  stage: { position: 'absolute', left: 0, top: 0, width: STAGE.w, height: STAGE.h },
  phone: { position: 'absolute', left: PHONE.x, top: PHONE.y, width: PHONE.w, height: PHONE.h, borderRadius: PHONE.r, overflow: 'hidden' },
  paper: { backgroundColor: CRAYON.card },
  letter: { position: 'absolute', left: 76, top: 154 },
  days: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 56, lineHeight: 70, color: CRAYON.ink },
  daysSmall: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 34, lineHeight: 42, color: CRAYON.ink },
  daysTiny: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 24, lineHeight: 30, color: CRAYON.ink },
  card: { backgroundColor: CRAYON.card, borderRadius: 20, borderWidth: 2.4, borderColor: CRAYON.ink, alignItems: 'center', justifyContent: 'center' },
  ask: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 34, lineHeight: 38, color: CRAYON.coral },
  bubble: { height: 62, borderRadius: 22, paddingHorizontal: 18, justifyContent: 'center' },
  ring: { position: 'absolute', left: 114, top: 294, width: 72, height: 72, borderRadius: 36, borderWidth: 5, borderColor: CRAYON.ink },
  // 테두리 안쪽만 — 판이 휴대폰 밖으로 새지 않게 자른다
  screen: { position: 'absolute', left: PHONE.x + 2, top: PHONE.y + 2, width: PHONE.w - 4, height: PHONE.h - 4, borderRadius: PHONE.r - 2, overflow: 'hidden' },
  sheet: { position: 'absolute', left: 0, right: 0, top: 150, bottom: 0, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: CRAYON.paper, alignItems: 'center' },
  add: { position: 'absolute', bottom: 44, width: 170, height: 44, borderRadius: 22, backgroundColor: CRAYON.coral, alignItems: 'center', justifyContent: 'center' },
  widgetSpot: { position: 'absolute', left: WIDGET.x - PHONE.x - 2, top: WIDGET.y - PHONE.y - 2 },
  // 도화지 가운데(150, 236)를 축으로 줄어든다
  canvasPivot: { transformOrigin: '150px 236px' },
  canvas: { position: 'absolute', left: 52, top: 138, width: 196, height: 196, borderRadius: 34, borderWidth: 3, borderColor: CRAYON.ink, backgroundColor: CRAYON.card },
  icon: { position: 'absolute', width: ICON.size, height: ICON.size, borderRadius: 12, backgroundColor: CRAYON.card, alignItems: 'center', justifyContent: 'center' },
  menu: { width: 116, height: 46, borderRadius: 16, backgroundColor: CRAYON.card, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  pill: { width: 50, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
