/**
 * PartnerSheet — 연결된 상대 중 한 사람을 고르는 시트(097).
 * 홈·내 정보의 «상대 바꾸기»와 Pro 의 «함께 쓰는 상대»가 같이 쓴다. 고른 사람 옆에 하트.
 */
import { type ReactNode } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { HeartMark } from '@/components/couple/CoupleArt';
import { CrayonBox } from '@/components/couple/CrayonBox';
import { CrayonRow } from '@/components/couple/CrayonRow';
import { CrayonSheet } from '@/components/couple/CrayonSheet';
import { CRAYON, SETTINGS_CARD } from '@/constants/coupleTheme';
import { daysTogether } from '@/lib/coupleDays';
import type { CoupleSummary } from '@/services/coupleService';

export interface PartnerSheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  /** 고를 수 있는 상대들(상대가 있는 연결만) */
  couples: CoupleSummary[];
  /** 지금 고른 상대와의 공간 */
  selectedId: string | null;
  onSelect: (spaceId: string) => void;
  /** 목록 아래 한 줄(오류) */
  notice?: string | null | undefined;
  /** 맨 아래 단추(«새 상대 부르기») */
  children?: ReactNode;
  testID: string;
}

export function PartnerSheet({ visible, onClose, title, couples, selectedId, onSelect, notice, children, testID }: PartnerSheetProps) {
  const { t } = useTranslation();
  return (
    <CrayonSheet visible={visible} onClose={onClose} testID={testID}>
      <Text style={styles.head} accessibilityRole="header">{title}</Text>
      {/* 50명까지라 목록만 굴러가고 제목·단추는 자리를 지킨다 */}
      <ScrollView style={styles.list}>
        <CrayonBox seed={91} style={SETTINGS_CARD}>
          {couples.map((c, i) => (
            <CrayonRow
              key={c.spaceId}
              label={c.partner?.nickname || t('couple.q_partner_default')}
              // 이름이 같은 상대도 가를 수 있게
              sub={c.startedOn ? t('couple.day_count', { count: daysTogether(c.startedOn) }) : undefined}
              selected={c.spaceId === selectedId}
              right={c.spaceId === selectedId ? <HeartMark /> : null}
              onPress={() => onSelect(c.spaceId)}
              last={i === couples.length - 1}
              testID={`${testID}-row-${i}`}
            />
          ))}
        </CrayonBox>
      </ScrollView>
      {notice && <Text style={styles.notice}>{notice}</Text>}
      {children}
    </CrayonSheet>
  );
}

const styles = StyleSheet.create({
  head: { fontSize: 15, fontWeight: '700', color: CRAYON.ink },
  list: { flexGrow: 0, flexShrink: 1 },
  notice: { fontSize: 13, color: CRAYON.danger, textAlign: 'center' },
});
