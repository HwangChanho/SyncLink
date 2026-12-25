/**
 * QuestionDemo — 둘러보기(로그인 안 함) 사람에게 보이는 «예시» 오늘의 질문(LEAD 12-21 «예시 커플 화면»).
 *
 * 실제 질문 탭과 같은 짜임: 질문 카드 → 내 답(예시) → 잠긴 봉투 + 상대 자리 → «로그인하고 답하기».
 * 버튼을 누르면 로그인 안내 시트(퍼널 login_prompt:couple_question).
 */
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { BalanceView } from '@/components/couple/BalanceGame';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { Envelope, Seat } from '@/components/couple/CoupleArt';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { questionFontFor } from '@/constants/fonts';
import { BALANCE_PAIRS } from '@/lib/coupleBalance';
import { DEMO_QUESTION_ID } from '@/lib/coupleDemo';
import { useLoginPromptStore } from '@/stores/loginPromptStore';

/** 예시 문제 — 아직 고르지 않은 첫 문제 */
const DEMO_BALANCE = { round: 1, pair: BALANCE_PAIRS[0]!, mine: null, partner: null, partnerPicked: false };

export function QuestionDemo() {
  const { t, i18n } = useTranslation();
  const openPrompt = useLoginPromptStore((s) => s.open);
  const questionFont = questionFontFor(i18n.language, t('couple.demo_q'));

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.column} showsVerticalScrollIndicator={false} testID="couple-question-demo">
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">{t('couple.q_title')}</Text>
          <View style={styles.badge}><Text style={styles.badgeText}>{t('auth.guest.demo_badge')}</Text></View>
          <Text style={styles.number}>#{DEMO_QUESTION_ID}</Text>
        </View>

        <CrayonBox seed={21} style={styles.questionCard}>
          <Text style={[styles.questionText, questionFont ? { fontFamily: questionFont } : null]}>{t('couple.demo_q')}</Text>
        </CrayonBox>

        <CrayonBox seed={22} style={styles.answerCard}>
          <Text style={styles.who}>{t('couple.demo_me')}</Text>
          <Text style={styles.answerText}>{t('couple.demo_my_answer')}</Text>
        </CrayonBox>

        <CrayonBox seed={23} style={styles.lockCard}>
          <View style={styles.lockRow}>
            <Envelope width={72} locked />
            <Seat label={t('couple.demo_partner')} color={CRAYON.sky} size={56} />
          </View>
          <Text style={styles.subText}>{t('couple.q_lock_hint')}</Text>
        </CrayonBox>

        <View style={styles.cta}>
          <CrayonButton
            label={t('couple.demo_answer_cta')}
            onPress={() => openPrompt('couple_question', t('couple.demo_prompt'))}
            testID="couple-question-demo-cta"
          />
        </View>

        <BalanceView
          today={DEMO_BALANCE}
          partnerName={t('couple.demo_partner')}
          onPick={() => openPrompt('couple_question', t('couple.demo_prompt'))}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: CRAYON.paper },
  column: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 20, paddingBottom: 32, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 12 },
  title: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 32, color: CRAYON.ink, flex: 1 },
  badge: { paddingHorizontal: 10, paddingVertical: 3, borderRadius: 12, backgroundColor: CRAYON.highlight },
  badgeText: { fontSize: 12, fontWeight: '700', color: CRAYON.ink },
  number: { fontSize: 14, color: CRAYON.inkSub },
  questionCard: { paddingVertical: 24, paddingHorizontal: 20 },
  questionText: { fontSize: 28, lineHeight: 38, color: CRAYON.ink },
  answerCard: { padding: 18, gap: 10 },
  who: { fontSize: 13, color: CRAYON.inkSub },
  answerText: { fontSize: 16, lineHeight: 24, color: CRAYON.ink },
  lockCard: { paddingVertical: 22, paddingHorizontal: 18, alignItems: 'center', gap: 12 },
  lockRow: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  subText: { fontSize: 14, color: CRAYON.inkSub, textAlign: 'center' },
  cta: { width: '75%', alignSelf: 'center', marginTop: 4 },
});
