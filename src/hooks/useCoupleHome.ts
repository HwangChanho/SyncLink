/**
 * useCoupleHome — 둘의 홈 카드 세 장(다음 기념일·오늘의 질문·최근 사진)의 서버 데이터(2.0).
 *
 * 화면에 들어올 때마다(useFocusEffect) 다시 읽는다 — 질문 탭에서 답하고 돌아오면 홈 카드가 바로 맞춰진다.
 * 세 가지는 서로 기다리지 않는다: 하나가 실패해도 나머지 카드는 보인다(실패한 카드는 빈 상태).
 * 오늘 일정·할 일은 기존 eventStore·todoStore 가 맡는다(캘린더와 같은 값).
 *
 * @param spaceId - 커플 공간 id(null 이면 아무것도 읽지 않는다)
 */
import { useCallback, useMemo, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { recall, remember } from '@/lib/spaceCache';
import { formatLocalDate } from '@/lib/coupleDays';
import type { CoupleLetter } from '@/lib/coupleLetter';
import type { CoupleMood, Mood } from '@/lib/coupleMood';
import { homeMilestone, type Milestone } from '@/lib/coupleMilestones';
import { pickQuestionView, type CoupleQuestionState, type QuestionView } from '@/lib/coupleQuestionDay';
import { useAutoMilestones, usePinned } from '@/stores/milestonePrefsStore';
import { listCoupleAnniversaries, type CoupleAnniversary } from '@/services/coupleAnniversaryService';
import { listLetters } from '@/services/coupleLetterService';
import { getMoods, setMood } from '@/services/coupleMoodService';
import { CoupleNudgeError, getQuestionState, nudgePartner } from '@/services/coupleQuestionService';
import { listPhotos, type CouplePhoto } from '@/services/couplePhotoService';
import { useAuthStore } from '@/stores/authStore';
import { useWidgetCoupleStore } from '@/stores/widgetCoupleStore';

/** 홈 사진 카드 장수(시안 = 폴라로이드 2장) */
const HOME_PHOTOS = 2;

export interface CoupleHomeData {
  /** 홈에 보일 디데이(오늘인 것 → 고정한 것 → 가까운 것) — null 이면 카드를 숨긴다 */
  milestone: Milestone | null;
  /** 기념일을 읽는 동안 카드 자리만 잡아 둘 값(보이지 않게 그린다) — 다 읽었으면 null */
  milestoneHold: Milestone | null;
  /** 첫 읽기가 끝났나(실패 포함) — 그 전에는 못 읽은 카드의 자리를 잡아 둔다 */
  settled: boolean;
  /** 질문 상태(콕 가능 여부 포함) — 아직 못 읽었으면 null */
  questionState: CoupleQuestionState | null;
  /** 오늘 질문 모습 */
  questionView: QuestionView;
  /** 최근 사진 — null = 아직 읽는 중(빈 안내를 보이지 않는다) */
  photos: CouplePhoto[] | null;
  /** 두 사람의 마지막 마음 — null = 아직 못 읽음(자리를 숨긴다) */
  moods: CoupleMood[] | null;
  /** 내 마음 바꾸기(null = 지우기) — 실패하면 던진다 */
  pickMood: (mood: Mood | null) => Promise<void>;
  /** 편지(104) — null = 아직 못 읽음(카드를 숨긴다) */
  letters: CoupleLetter[] | null;
  /** 콕 찌르기 중 */
  nudging: boolean;
  /** 콕 결과 한 줄(성공·한도·잠시 뒤·오류) */
  nudgeNotice: string | null;
  reload: () => Promise<void>;
  nudge: () => Promise<void>;
}

/** 이 공간에서 마지막으로 읽은 카드 값(상대를 다시 골랐을 때 먼저 보인다) */
interface HomeCards {
  question?: CoupleQuestionState;
  photos?: CouplePhoto[];
  moods?: CoupleMood[];
}

/** 카드 하나를 읽을 때마다 그것만 바꿔 들고 있는다 */
function keep(spaceId: string, part: HomeCards): void {
  remember('home', spaceId, { ...recall<HomeCards>('home', spaceId), ...part });
}

export function useCoupleHome(spaceId: string | null, startedOn: string | null): CoupleHomeData {
  const { t } = useTranslation();
  // 홈은 상대마다 새로 만들어진다(key = 공간 id) → 처음 값으로만 쓰면 된다
  const [seen] = useState(() => recall<HomeCards>('home', spaceId));
  const [anniversaries, setAnniversaries] = useState<CoupleAnniversary[] | null>(() => recall('anniversaries', spaceId) ?? null);
  const [questionState, setQuestionState] = useState<CoupleQuestionState | null>(seen?.question ?? null);
  const [photos, setPhotos] = useState<CouplePhoto[] | null>(seen?.photos ?? null);
  const [moods, setMoods] = useState<CoupleMood[] | null>(seen?.moods ?? null);
  // 편지 화면과 같은 값을 쓴다(열쇠 «letters»)
  const [letters, setLetters] = useState<CoupleLetter[] | null>(() => recall('letters', spaceId) ?? null);
  /** 마음을 고른 횟수 — 고르기 전에 시작한 읽기가 늦게 와서 새 마음을 덮지 않게 한다 */
  const picks = useRef(0);
  const [settled, setSettled] = useState(false);
  const [nudging, setNudging] = useState(false);
  const [nudgeNotice, setNudgeNotice] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!spaceId) return;
    const picked = picks.current;
    await Promise.all([
      // 기념일을 못 읽어도 100일·주년은 계산할 수 있다
      listCoupleAnniversaries(spaceId)
        .catch(() => recall<CoupleAnniversary[]>('anniversaries', spaceId) ?? [])
        .then((list) => {
          setAnniversaries(list);
          remember('anniversaries', spaceId, list);
          useWidgetCoupleStore.getState().setAnniversaries(spaceId, list);
        }),
      getQuestionState(spaceId)
        .then((state) => {
          setQuestionState(state);
          keep(spaceId, { question: state });
          useWidgetCoupleStore.getState().setQuestion(spaceId, state);
        })
        .catch(() => setQuestionState(null)),
      listPhotos(spaceId, HOME_PHOTOS)
        .then((list) => { setPhotos(list); keep(spaceId, { photos: list }); })
        // 못 읽었으면 보이던 사진을 그대로 둔다(처음이면 빈 카드)
        .catch(() => setPhotos((old) => old ?? [])),
      getMoods(spaceId)
        .then((list) => {
          if (picked !== picks.current) return;
          setMoods(list);
          keep(spaceId, { moods: list });
        })
        // 못 읽었으면 보이던 것을 그대로 둔다(처음이면 자리를 숨긴 채로)
        .catch(() => undefined),
      listLetters(spaceId)
        .then((list) => { setLetters(list); remember('letters', spaceId, list); })
        .catch(() => undefined),
    ]);
    setSettled(true);
  }, [spaceId]);

  useFocusEffect(useCallback(() => {
    setNudgeNotice(null);
    void reload();
  }, [reload]));

  const pickMood = useCallback(async (mood: Mood | null) => {
    if (!spaceId) return;
    await setMood(spaceId, mood);
    picks.current += 1;
    // 저장이 끝난 값을 바로 넣는다 — 다시 읽다 실패해 «저장 안 됨»으로 보이는 일이 없다
    const userId = useAuthStore.getState().user?.id;
    const others = (recall<HomeCards>('home', spaceId)?.moods ?? []).filter((m) => m.userId !== userId);
    const list = mood && userId ? [...others, { userId, mood, at: new Date().toISOString() }] : others;
    setMoods(list);
    keep(spaceId, { moods: list });
  }, [spaceId]);

  /** 콕 찌르기 — 질문 탭과 같은 규칙(무료 하루 1번·Pro 무제한·1분 간격은 서버가 판정) */
  const nudge = useCallback(async () => {
    if (!spaceId || nudging) return;
    setNudging(true);
    setNudgeNotice(null);
    try {
      await nudgePartner(spaceId);
      setNudgeNotice(t('couple.q_nudged'));
      setQuestionState(await getQuestionState(spaceId));
    } catch (e) {
      const code = e instanceof CoupleNudgeError ? e.code : 'unknown';
      setNudgeNotice(
        code === 'limit' ? t('couple.q_nudge_limit')
          : code === 'too_soon' ? t('couple.q_nudge_soon')
            : t('couple.err_unknown'),
      );
    } finally {
      setNudging(false);
    }
  }, [spaceId, nudging, t]);

  // 날짜가 바뀌면(자정 뒤 다시 읽을 때) 새로 센다
  const auto = useAutoMilestones(spaceId);
  const pin = usePinned(spaceId);
  const today = formatLocalDate(new Date());
  const milestone = useMemo(
    () => (anniversaries && today ? homeMilestone(startedOn, anniversaries, new Date(), auto, pin) : null),
    [anniversaries, startedOn, auto, pin, today],
  );

  const milestoneHold = useMemo(
    () => (anniversaries ? null : homeMilestone(startedOn, [], new Date(), auto, null)),
    [anniversaries, startedOn, auto],
  );

  return {
    milestone,
    milestoneHold,
    settled,
    questionState,
    questionView: questionState ? pickQuestionView(questionState, new Date()) : { kind: 'none' },
    photos,
    moods,
    letters,
    pickMood,
    nudging,
    nudgeNotice,
    reload,
    nudge,
  };
}
