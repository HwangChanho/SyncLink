/**
 * CoupleHomeDemo — 둘러보기(로그인 안 함) 사람에게 보이는 «예시» 둘의 홈(LEAD 12-21 «예시 커플 화면»).
 *
 * 실제 홈과 같은 그림(CoupleHomeView)에 견본 값을 넣는다: 예시 이름 두 개 · 312일째 · 다음 기념일 · 상대 차례 질문
 * · 오늘 일정 두 줄 · 빈 폴라로이드 두 장. 맨 위에 «예시» 표, 머리 아래에 «시작하기»(로그인 화면).
 * 그 밖에 무엇을 눌러도 로그인 안내 시트(퍼널 login_prompt:couple_home) — 06-04 «로그인 벽 대신 둘러보기» 결정 유지.
 */
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CoupleHomeView } from '@/components/couple/home/CoupleHomeView';
import { LetterCard } from '@/components/couple/home/LetterCard';
import { MoodRow } from '@/components/couple/home/MoodRow';
import type { TodayItem } from '@/components/couple/home/TodayCard';
import { LocationCard } from '@/components/couple/location/LocationCard';
import { DEMO_PHOTO_URLS } from './demoPhotos';
import { CRAYON } from '@/constants/coupleTheme';
import { DEMO_LOCATION, DEMO_QUESTION_STATE, demoPhotoDates, demoStartedOn } from '@/lib/coupleDemo';
import { nextMilestone } from '@/lib/coupleMilestones';
import { pickQuestionView } from '@/lib/coupleQuestionDay';
import type { CouplePhoto } from '@/services/couplePhotoService';
import { useLoginPromptStore } from '@/stores/loginPromptStore';

export function CoupleHomeDemo() {
  const { t } = useTranslation();
  const openPrompt = useLoginPromptStore((s) => s.open);
  /** 무엇을 눌러도 — 로그인 안내 */
  const prompt = () => openPrompt('couple_home', t('couple.demo_prompt'));

  const me = t('couple.demo_me');
  const partner = t('couple.demo_partner');

  // 견본 값 — 화면이 열릴 때 한 번 만든다(오늘 기준)
  const demo = useMemo(() => {
    const now = new Date();
    const startedOn = demoStartedOn(now);
    const photos: CouplePhoto[] = demoPhotoDates(now, 2).map((takenOn, i) => ({
      id: `demo-${i}`, spaceId: 'demo', uploadedBy: 'demo', takenOn,
      storagePath: `demo/${i}`, createdAt: takenOn, url: DEMO_PHOTO_URLS[i] ?? null, caption: null,
    }));
    return { startedOn, milestone: nextMilestone(startedOn, [], now), photos, view: pickQuestionView(DEMO_QUESTION_STATE, now) };
  }, []);

  const todayItems: TodayItem[] = [
    { key: 'demo-dinner', time: '19:00', title: t('auth.guest.demo_dinner'), who: me, mine: true, todoId: null },
    { key: 'demo-movie', time: null, title: t('auth.guest.demo_movie'), who: partner, mine: false, todoId: 'demo' },
  ];

  return (
    <CoupleHomeView
      myName={me}
      partnerName={partner}
      startedOn={demo.startedOn}
      milestone={demo.milestone}
      questionView={demo.view}
      questionState={DEMO_QUESTION_STATE}
      nudging={false}
      nudgeNotice={null}
      todayItems={todayItems}
      photos={demo.photos}
      savingDate={false}
      notice={null}
      mood={<MoodRow mine="sun" partner="miss" myName={me} partnerName={partner} onPick={prompt} onCall={prompt} callLeft={0} onPrompt={prompt} />}
      letter={<LetterCard letters={[]} partnerName={partner} onOpen={prompt} />}
      location={<LocationCard {...DEMO_LOCATION} myName={me} partnerName={partner} onOpen={prompt} />}
      badge={(
        <View style={styles.badgeRow}>
          <View style={styles.badge} testID="couple-demo-badge">
            <Text style={styles.badgeText}>{t('auth.guest.demo_badge')}</Text>
          </View>
        </View>
      )}
      afterHero={(
        <View style={styles.start}>
          <CrayonButton label={t('couple.demo_start')} onPress={() => router.push('/auth/login')} testID="couple-demo-start" />
        </View>
      )}
      onPickDate={prompt}
      onCall={prompt}
      onOpenMilestone={prompt}
      onNudge={prompt}
      onOpenQuestion={prompt}
      onOpenPlay={prompt}
      onOpenToday={prompt}
      onCompleteTodo={prompt}
      onOpenPhotos={prompt}
    />
  );
}

const styles = StyleSheet.create({
  badgeRow: { alignItems: 'center', paddingTop: 12 },
  badge: { paddingHorizontal: 12, paddingVertical: 4, borderRadius: 12, backgroundColor: CRAYON.highlight },
  badgeText: { fontSize: 12, fontWeight: '700', color: CRAYON.ink },
  start: { width: '75%', alignSelf: 'center' },
});
