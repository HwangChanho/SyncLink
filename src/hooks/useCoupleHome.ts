/**
 * useCoupleHome — 둘의 홈 카드 세 장(다음 기념일·오늘의 질문·최근 사진)의 서버 데이터(2.0).
 *
 * 화면에 들어올 때마다(useFocusEffect) 다시 읽는다 — 질문 탭에서 답하고 돌아오면 홈 카드가 바로 맞춰진다.
 * 세 가지는 서로 기다리지 않는다: 하나가 실패해도 나머지 카드는 보인다(실패한 카드는 빈 상태).
 * 오늘 일정·할 일은 기존 eventStore·todoStore 가 맡는다(캘린더와 같은 값).
 *
 * @param spaceId - 커플 공간 id(null 이면 아무것도 읽지 않는다)
 */
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { nextMilestone, type Milestone } from '@/lib/coupleMilestones';
import { pickQuestionView, type CoupleQuestionState, type QuestionView } from '@/lib/coupleQuestionDay';
import { listCoupleAnniversaries } from '@/services/coupleAnniversaryService';
import { CoupleNudgeError, getQuestionState, nudgePartner } from '@/services/coupleQuestionService';
import { listPhotos, type CouplePhoto } from '@/services/couplePhotoService';
import { useWidgetCoupleStore } from '@/stores/widgetCoupleStore';

/** 홈 사진 카드 장수(시안 = 폴라로이드 2장) */
const HOME_PHOTOS = 2;

export interface CoupleHomeData {
  /** 다음 기념일 — null 이면 카드를 숨긴다 */
  milestone: Milestone | null;
  /** 질문 상태(콕 가능 여부 포함) — 아직 못 읽었으면 null */
  questionState: CoupleQuestionState | null;
  /** 오늘 질문 모습 */
  questionView: QuestionView;
  /** 최근 사진 — null = 아직 읽는 중(빈 안내를 보이지 않는다) */
  photos: CouplePhoto[] | null;
  /** 콕 찌르기 중 */
  nudging: boolean;
  /** 콕 결과 한 줄(성공·한도·잠시 뒤·오류) */
  nudgeNotice: string | null;
  reload: () => Promise<void>;
  nudge: () => Promise<void>;
}

export function useCoupleHome(spaceId: string | null, startedOn: string | null): CoupleHomeData {
  const { t } = useTranslation();
  const [milestone, setMilestone] = useState<Milestone | null>(null);
  const [questionState, setQuestionState] = useState<CoupleQuestionState | null>(null);
  const [photos, setPhotos] = useState<CouplePhoto[] | null>(null);
  const [nudging, setNudging] = useState(false);
  const [nudgeNotice, setNudgeNotice] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!spaceId) return;
    await Promise.all([
      // 기념일을 못 읽어도 100일·주년은 계산할 수 있다
      listCoupleAnniversaries(spaceId)
        .catch(() => [])
        .then((list) => {
          setMilestone(nextMilestone(startedOn, list));
          useWidgetCoupleStore.getState().setAnniversaries(spaceId, list);
        }),
      getQuestionState(spaceId)
        .then((state) => {
          setQuestionState(state);
          useWidgetCoupleStore.getState().setQuestion(spaceId, state);
        })
        .catch(() => setQuestionState(null)),
      listPhotos(spaceId, HOME_PHOTOS).then(setPhotos).catch(() => setPhotos([])),
    ]);
  }, [spaceId, startedOn]);

  useFocusEffect(useCallback(() => {
    setNudgeNotice(null);
    void reload();
  }, [reload]));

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

  return {
    milestone,
    questionState,
    questionView: questionState ? pickQuestionView(questionState, new Date()) : { kind: 'none' },
    photos,
    nudging,
    nudgeNotice,
    reload,
    nudge,
  };
}
