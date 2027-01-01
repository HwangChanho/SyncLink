/**
 * 같이 놀기 — 만났을 때 휴대폰 하나로 하는 놀이들(12-30 LEAD «둘이 같이할수 있는 컨텐츠 더»). 홈의 «같이 놀기» 카드에서 열린다.
 * 서버에 아무것도 저장하지 않는다.
 */
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonRow } from '@/components/couple/CrayonRow';
import { CrayonScreen } from '@/components/couple/CrayonScreen';
import { CHIP_ENTRY, type PlayGame } from '@/components/couple/play/chipEntry';
import { CardsArt, SpinArt, TelepathyArt } from '@/components/couple/play/PlayArt';
import { SETTINGS_CARD } from '@/constants/coupleTheme';

const GAMES: readonly PlayGame[] = [
  { key: 'telepathy', path: '/couple/play/telepathy', icon: <TelepathyArt />, label: 'couple.pl_tele', sub: 'couple.pl_tele_sub' },
  { key: 'who', path: '/couple/play/who', icon: <SpinArt />, label: 'couple.pl_who', sub: 'couple.pl_who_sub' },
  { key: 'missions', path: '/couple/play/missions', icon: <CardsArt />, label: 'couple.pl_mission', sub: 'couple.pl_mission_sub' },
  ...(CHIP_ENTRY ? [CHIP_ENTRY] : []),
];

export default function PlayScreen() {
  const { t } = useTranslation();
  return (
    <CrayonScreen title={t('couple.pl_title')} testID="couple-play">
      <CrayonBox seed={71} style={SETTINGS_CARD}>
        {GAMES.map((g, i) => (
          <CrayonRow key={g.key} icon={g.icon} label={t(g.label)} sub={t(g.sub)} last={i === GAMES.length - 1}
            onPress={() => router.push(g.path)} testID={`couple-play-${g.key}`} />
        ))}
      </CrayonBox>
    </CrayonScreen>
  );
}
