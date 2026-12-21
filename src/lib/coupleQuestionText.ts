/**
 * coupleQuestionText — 오늘의 질문 카드에 쓰는 두 줄(제목·상태). 둘의 홈과 홈 화면 위젯이 같은 말을 쓴다.
 */
import type { TFunction } from 'i18next';
import type { QuestionView } from './coupleQuestionDay';

/**
 * @param view        - 오늘 보여 줄 모습(pickQuestionView)
 * @param partnerName - 상대 이름. 아직 안 들어왔으면 null
 * @param t           - 번역 함수
 * @returns 제목(«오늘의 질문 #12»)과 상태 한 줄(«내 차례예요» 등)
 */
export function questionCardText(
  view: QuestionView,
  partnerName: string | null,
  t: TFunction,
): { title: string; line: string } {
  const title = view.kind === 'none' ? t('couple.q_title') : `${t('couple.q_title')} #${view.questionId}`;
  const line = view.kind === 'none' ? t('couple.q_none')
    : view.kind === 'answer' ? t('couple.h_q_my_turn')
      : view.kind === 'opened' ? t('couple.h_q_opened')
        : partnerName != null ? t('couple.h_q_partner_turn', { name: partnerName })
          : t('couple.h_q_alone');
  return { title, line };
}
