/**
 * QuestionCard — 둘의 홈 «오늘의 질문» 카드(시안 mock-crayon: 봉투 + «오늘의 질문 #12» + 상태 한 줄 + 콕 찌르기).
 *
 * 봉투·글 자리를 누르면 질문 탭(콕 버튼은 그 옆에 따로 — 버튼 안에 버튼을 넣지 않는다). 상태 한 줄:
 *   none → 준비 중 · answer → 내 차례(상대가 먼저 답했으면 봉투에 1) · waiting → 상대 차례(혼자면 «둘이 되면 열려요»)
 *   · opened → 둘 다 답했어요
 * 콕 찌르기는 «상대 차례이고 서버가 막지 않을 때»만 보인다(막힌 이유는 콕을 누른 뒤 한 줄로 알린다).
 */
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { Envelope } from '@/components/couple/CoupleArt';
import { CRAYON } from '@/constants/coupleTheme';
import type { CoupleQuestionState, QuestionView } from '@/lib/coupleQuestionDay';

export interface QuestionCardProps {
  view: QuestionView;
  state: CoupleQuestionState | null;
  /** 상대 이름(없으면 기본 «상대») */
  partnerName: string;
  /** 상대가 들어왔나 */
  hasPartner: boolean;
  nudging: boolean;
  nudgeNotice: string | null;
  onNudge: () => void;
  /** 봉투·글 자리를 눌렀을 때(실제 = 질문 탭 · 예시 = 로그인 안내) */
  onOpen: () => void;
}

export function QuestionCard({ view, state, partnerName, hasPartner, nudging, nudgeNotice, onNudge, onOpen }: QuestionCardProps) {
  const { t } = useTranslation();

  // 상태 한 줄 — 상태를 아직 못 읽었으면(읽는 중·실패) 비운다(«준비 중»이 잠깐 보이던 문제 — 웹 실기)
  const line = state == null ? ' '
    : view.kind === 'none' ? t('couple.q_none')
    : view.kind === 'answer' ? t('couple.h_q_my_turn')
      : view.kind === 'waiting' ? (hasPartner ? t('couple.h_q_partner_turn', { name: partnerName }) : t('couple.h_q_alone'))
        : t('couple.h_q_opened');
  const canNudge = view.kind === 'waiting' && hasPartner && state?.nudgeBlock == null;

  return (
    <CrayonBox seed={22} style={styles.card} testID="couple-home-question">
      <Pressable onPress={onOpen} accessibilityRole="button" style={styles.open} testID="couple-home-question-open">
        <Envelope
          width={64}
          locked={view.kind === 'waiting'}
          badge={view.kind === 'answer' && view.partnerAnswered ? 1 : 0}
        />
        <View style={styles.body}>
          <Text style={styles.title} numberOfLines={1}>
            {view.kind === 'none' ? t('couple.q_title') : `${t('couple.q_title')} #${view.questionId}`}
          </Text>
          <Text style={styles.line} numberOfLines={2}>{nudgeNotice ?? line}</Text>
        </View>
      </Pressable>
      {canNudge && (
        <Pressable onPress={onNudge} disabled={nudging} hitSlop={12} accessibilityRole="button" testID="couple-home-nudge">
          {nudging
            ? <ActivityIndicator color={CRAYON.coral} />
            : <Text style={styles.nudge}>{t('couple.q_nudge')}</Text>}
        </Pressable>
      )}
    </CrayonBox>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 18, paddingVertical: 16 },
  open: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 14 },
  body: { flex: 1, gap: 4 },
  title: { fontSize: 17, fontWeight: '700', color: CRAYON.ink },
  line: { fontSize: 14, color: CRAYON.inkSub },
  nudge: { fontSize: 15, fontWeight: '700', color: CRAYON.coral },
});
