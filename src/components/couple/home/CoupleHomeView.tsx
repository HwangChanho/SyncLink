/**
 * CoupleHomeView — 둘의 홈 «그리기만» 하는 부분(2.0 단계 D · 시안 mock-crayon «둘의 홈»).
 *
 *  ┌ (badge)       둘러보기 예시면 «예시» 표
 *  ├ HomeHero      이름 ♥ 이름 · 큰 «312일째» · «2026. 2. 11.부터»(혼자면 «부르기», 날짜 없으면 «사귄 날 정하기»)
 *  ├ (afterHero)   둘러보기 예시면 «시작하기» 버튼
 *  ├ (plans)       볼 것이 남은 약속(있을 때만)
 *  ├ (mood)        마음 날씨 두 자리(상대가 있을 때만)
 *  ├ MilestoneCard 다음 기념일 D-N + 막대
 *  ├ (location)    둘의 위치(상대가 있을 때만)
 *  ├ QuestionCard  오늘의 질문 상태 + 콕 찌르기
 *  ├ PlayCard      같이 놀기 — 만났을 때 휴대폰 하나로
 *  ├ (letter)      편지 — 열 수 있는 것·봉해진 것, 없으면 쓰기
 *  ├ TodayCard     오늘 일정·할 일(누가)
 *  ├ PhotoPair     최근 사진 두 장
 *  └ DrawFab       오른쪽 아래 연필 — 그림 그려 보내기(상대가 있을 때만)
 * 데이터·누름 처리는 모두 밖에서 받는다 — 실제 홈(CoupleHome)과 둘러보기 예시(CoupleHomeDemo)가 같은 모습을 쓴다.
 * 폭 480 기둥(다른 커플 화면과 같다) · 종이 바탕 고정(다크 모드는 아직 정하지 않음).
 */
import type { ReactNode } from 'react';
import { Platform, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text } from '@/components/common/AppText';
import { useOfflineBannerShown } from '@/components/common/OfflineBanner';
import { CRAYON } from '@/constants/coupleTheme';
import type { Milestone } from '@/lib/coupleMilestones';
import type { CoupleQuestionState, QuestionView } from '@/lib/coupleQuestionDay';
import type { CouplePhoto } from '@/services/couplePhotoService';
import { DrawFab } from '@/components/couple/draw/DrawFab';
import { HomeHero } from './HomeHero';
import { CardHold } from './CardHold';
import { MilestoneCard } from './MilestoneCard';
import { PhotoPair } from './PhotoPair';
import { PlayCard } from './PlayCard';
import { QuestionCard } from './QuestionCard';
import { TodayCard, type TodayItem } from './TodayCard';

/** 기둥 폭·좌우 여백 */
const COLUMN_MAX = 480;
const SIDE = 20;

export interface CoupleHomeViewProps {
  myName: string;
  /** 상대 이름 — 아직 안 들어왔으면 null */
  partnerName: string | null;
  startedOn: string | null;
  milestone: Milestone | null;
  /** 읽는 동안 디데이 카드 자리만 잡아 둘 값 */
  milestoneHold?: Milestone | null;
  questionView: QuestionView;
  questionState: CoupleQuestionState | null;
  nudging: boolean;
  nudgeNotice: string | null;
  todayItems: TodayItem[];
  /** 오늘 일정을 아직 읽는 중(예시 화면은 늘 다 읽은 상태) */
  todayLoading?: boolean | undefined;
  /** null = 아직 읽는 중 */
  photos: CouplePhoto[] | null;
  savingDate: boolean;
  /** 머리 부분 아래 한 줄(오류 등) */
  notice: string | null;
  /** 맨 위 작은 표(둘러보기 = «예시») */
  badge?: ReactNode | undefined;
  /** 머리 부분 바로 아래(둘러보기 = «시작하기» 버튼) */
  afterHero?: ReactNode | undefined;
  /** 당겨서 새로 고침(앱만) — 없으면 끈다 */
  refreshing?: boolean | undefined;
  onRefresh?: (() => void) | undefined;
  onPickDate: (value: string) => void;
  onCall: (otherApp?: boolean) => void;
  /** 상대 바꾸기 — 상대가 둘 이상일 때만 */
  onSwitch?: (() => void) | undefined;
  /** 기념일 카드를 눌렀을 때(실제 = 기념일 화면 · 예시 = 로그인 안내) */
  onOpenMilestone: () => void;
  onNudge: () => void;
  onOpenQuestion: () => void;
  onOpenPlay: () => void;
  onOpenToday: () => void;
  onCompleteTodo: (todoId: string) => void;
  onOpenPhotos: () => void;
  /** 볼 것이 남은 약속(PlanCards) — 없으면 비운다 */
  plans?: ReactNode | undefined;
  /** 마음 날씨(MoodRow) — 없으면 비운다(상대가 없음·아직 못 읽음) */
  mood?: ReactNode | undefined;
  /** 편지 카드(LetterCard) — 없으면 비운다(아직 못 읽음) */
  letter?: ReactNode | undefined;
  /** 위치 카드(LocationCard) — 없으면 비운다(상대가 없음) */
  location?: ReactNode | undefined;
  /** 그림 그리기 — 없으면 연필을 숨긴다(상대가 없음 · 둘러보기) */
  onDraw?: (() => void) | undefined;
  /** 화면 맨 아래 고정(광고 배너) — 연필·내용과 겹치지 않는다 */
  footer?: ReactNode | undefined;
}

export function CoupleHomeView(props: CoupleHomeViewProps) {
  const {
    myName, partnerName, startedOn, milestone, milestoneHold, questionView, questionState, nudging, nudgeNotice,
    todayItems, todayLoading, photos, savingDate, notice, badge, afterHero, plans, mood, letter, location, refreshing, onRefresh,
    onPickDate, onCall, onSwitch, onOpenMilestone, onNudge, onOpenQuestion, onOpenPlay, onOpenToday, onCompleteTodo, onOpenPhotos, onDraw, footer,
  } = props;

  // SafeAreaView 는 iOS 에서 첫 장면을 여백 없이 그린 뒤 밀어 내려, 앱을 켤 때 홈이 튀어 보인다 → 값을 바로 읽어 준다
  const insets = useSafeAreaInsets();
  const bannerShown = useOfflineBannerShown((s) => s.shown);

  return (
    <View style={[styles.screen, { paddingTop: bannerShown ? 0 : insets.top, paddingLeft: insets.left, paddingRight: insets.right }]}>
      <View style={styles.body}>
      <ScrollView
        contentContainerStyle={styles.column}
        showsVerticalScrollIndicator={false}
        refreshControl={Platform.OS !== 'web' && onRefresh
          ? <RefreshControl refreshing={refreshing ?? false} onRefresh={onRefresh} tintColor={CRAYON.coral} />
          : undefined}
        testID="couple-home"
      >
        {badge}
        <HomeHero
          myName={myName}
          partnerName={partnerName}
          startedOn={startedOn}
          savingDate={savingDate}
          onPickDate={onPickDate}
          onCall={onCall}
          onSwitch={onSwitch}
        />
        {afterHero}
        {notice && <Text style={styles.notice}>{notice}</Text>}
        {plans}
        {mood}
        {milestone && <MilestoneCard milestone={milestone} onOpen={onOpenMilestone} />}
        {!milestone && milestoneHold && <CardHold><MilestoneCard milestone={milestoneHold} onOpen={onOpenMilestone} /></CardHold>}
        {location}
        <QuestionCard
          view={questionView}
          state={questionState}
          partnerName={partnerName ?? ''}
          hasPartner={partnerName != null}
          nudging={nudging}
          nudgeNotice={nudgeNotice}
          onNudge={onNudge}
          onOpen={onOpenQuestion}
        />
        <PlayCard onOpen={onOpenPlay} />
        {letter}
        <TodayCard items={todayItems} loading={todayLoading} onCompleteTodo={onCompleteTodo} onOpen={onOpenToday} />
        <PhotoPair photos={photos} onOpen={onOpenPhotos} />
        <View style={styles.bottom} />
      </ScrollView>
      {onDraw && <DrawFab onPress={onDraw} />}
      </View>
      {footer}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CRAYON.paper },
  body: { flex: 1 },
  column: { width: '100%', maxWidth: COLUMN_MAX, alignSelf: 'center', paddingHorizontal: SIDE, gap: 16 },
  notice: { fontSize: 13, color: CRAYON.danger, textAlign: 'center' },
  // 마지막 사진이 연필에 가리지 않을 만큼
  bottom: { height: 84 },
});
