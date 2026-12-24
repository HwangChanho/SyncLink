/**
 * 지난 답(2.2) — 둘 다 답한 질문을 최근 것부터 모아 본다. 오늘의 질문 탭의 «지난 답»에서 열린다.
 * 아직 한 사람만 답한 질문은 넣지 않는다(상대 답은 서버도 주지 않는다).
 */
import { useCallback, useState } from 'react';
import { ActivityIndicator, FlatList, StyleSheet, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { Envelope } from '@/components/couple/CoupleArt';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonScreen } from '@/components/couple/CrayonScreen';
import { NoCouple } from '@/components/couple/NoCouple';
import { PartnerTag } from '@/components/couple/PartnerTag';
import { CRAYON } from '@/constants/coupleTheme';
import { questionFontFor } from '@/constants/fonts';
import { toQuestionLocale } from '@/lib/coupleQuestionText';
import { recall, remember } from '@/lib/spaceCache';
import { listOpenedAnswers, type OpenedAnswer } from '@/services/coupleQuestionService';
import type { CoupleSummary } from '@/services/coupleService';
import { useCoupleStore } from '@/stores/coupleStore';

export default function AnswersScreen() {
  const couple = useCoupleStore((s) => s.couple);
  if (!couple) return <NoCouple />;
  return <Answers key={couple.spaceId} couple={couple} />;
}

function Answers({ couple }: { couple: CoupleSummary }) {
  const { t, i18n } = useTranslation();
  const locale = toQuestionLocale(i18n.language);
  const { spaceId } = couple;
  const kind = `answers-${locale}`;
  const [list, setList] = useState<OpenedAnswer[] | null>(() => recall<OpenedAnswer[]>(kind, spaceId) ?? null);
  const [failed, setFailed] = useState(false);
  const hasMany = useCoupleStore((s) => s.couples.length > 1);
  const partnerName = couple.partner?.nickname || t('couple.q_partner_default');

  const load = useCallback(async () => {
    try {
      const next = await listOpenedAnswers(spaceId, locale);
      remember(kind, spaceId, next);
      setList(next);
      setFailed(false);
    } catch {
      setFailed(true); // 전에 읽은 것이 있으면 그대로 보인다
    }
  }, [spaceId, locale, kind]);
  useFocusEffect(useCallback(() => { void load(); }, [load]));

  return (
    <CrayonScreen title={t('couple.q_past')} scroll={false} testID="couple-answers">
      <FlatList
        data={list ?? []}
        keyExtractor={(a) => String(a.question.id)}
        contentContainerStyle={styles.column}
        showsVerticalScrollIndicator={false}
        initialNumToRender={6}
        // 상대가 하나면 머리 칸 자체를 두지 않는다(빈 칸에도 간격이 붙는다)
        ListHeaderComponent={hasMany ? <PartnerTag /> : null}
        ListEmptyComponent={(
          <View style={styles.center}>
            {list === null && !failed && <ActivityIndicator color={CRAYON.coral} />}
            {list !== null && <><Envelope width={96} /><Text style={styles.sub}>{t('couple.q_lock_hint')}</Text></>}
            {list === null && failed && (
              <>
                <Text style={styles.sub}>{t('couple.err_unknown')}</Text>
                <View style={styles.retry}>
                  <CrayonButton label={t('common.retry')} variant="secondary" onPress={() => { setFailed(false); void load(); }} />
                </View>
              </>
            )}
          </View>
        )}
        renderItem={({ item }) => {
          const font = questionFontFor(item.question.bodyLocale, item.question.body);
          return (
            <CrayonBox seed={item.question.id} style={styles.card} testID="couple-answers-card">
              <View>
                <Text style={styles.sub14}>#{item.question.id}</Text>
                <Text style={[styles.question, font ? { fontFamily: font } : null]}>{item.question.body}</Text>
              </View>
              <Answer who={t('couple.me')} color={CRAYON.coral} body={item.mine} />
              <Answer who={partnerName} color={CRAYON.sky} body={item.partner} />
            </CrayonBox>
          );
        }}
      />
    </CrayonScreen>
  );
}

/** 한 사람의 답 — 이름 앞 점 색은 홈 «오늘» 카드와 같다(나 = 코랄, 상대 = 하늘) */
function Answer({ who, color, body }: { who: string; color: string; body: string }) {
  return (
    <View style={styles.answer}>
      <View style={styles.who}>
        <View style={[styles.dot, { backgroundColor: color }]} />
        <Text style={styles.sub14} numberOfLines={1}>{who}</Text>
      </View>
      <Text style={styles.body}>{body}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: 480, alignSelf: 'center', paddingHorizontal: 20, paddingTop: 8, paddingBottom: 32, gap: 14 },
  center: { alignItems: 'center', gap: 14, marginTop: 56 },
  retry: { width: 200 },
  sub: { fontSize: 14, color: CRAYON.inkSub, textAlign: 'center' },
  card: { paddingVertical: 18, paddingHorizontal: 20, gap: 14 },
  question: { fontSize: 22, lineHeight: 31, color: CRAYON.ink },
  answer: { gap: 4 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  sub14: { flexShrink: 1, fontSize: 14, color: CRAYON.inkSub },
  body: { fontSize: 16, lineHeight: 24, color: CRAYON.ink },
});
