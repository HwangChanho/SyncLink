/**
 * PartnerTag — 지금 «누구와의 화면»인지 알려 주는 작은 이름표(♥ 도윤 ⌄). 누르면 상대를 바꾼다.
 *
 * 질문·캘린더·사진 탭의 제목 바로 아래에 둔다 — 상대가 둘 이상이면 답·일정·사진이 엉뚱한 사람에게 갈 수 있다.
 * 상대가 하나(또는 없음)면 아무것도 그리지 않는다: 늘 같은 이름이라 글만 늘어난다.
 */
import { useState } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { HeartMark } from '@/components/couple/CoupleArt';
import { SwitchPartnerSheet } from '@/components/couple/SwitchPartnerSheet';
import { CRAYON } from '@/constants/coupleTheme';
import { useCoupleStore } from '@/stores/coupleStore';

export function PartnerTag() {
  const { t } = useTranslation();
  const many = useCoupleStore((s) => s.couples.length > 1);
  const partner = useCoupleStore((s) => s.couple?.partner ?? null);
  const [open, setOpen] = useState(false);
  if (!many || !partner) return null;
  const name = partner.nickname || t('couple.q_partner_default');

  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        hitSlop={10}
        style={({ pressed }) => [styles.tag, pressed && styles.pressed]}
        accessibilityRole="button"
        accessibilityLabel={`${t('couple.partners')}, ${name}`}
        testID="couple-partner-tag"
      >
        <HeartMark size={13} />
        <Text style={styles.name} numberOfLines={1}>{name}</Text>
        <Ionicons name="chevron-down" size={15} color={CRAYON.inkSub} />
      </Pressable>
      <SwitchPartnerSheet visible={open} onClose={() => setOpen(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  // 제목에 딸린 글이라 제목 쪽으로 붙인다(부모 간격 12~14 를 되돌림)
  tag: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: 6, maxWidth: '100%', marginTop: -8, paddingVertical: 4 },
  name: { flexShrink: 1, fontSize: 15, color: CRAYON.inkSub },
  pressed: { opacity: 0.6 },
});
