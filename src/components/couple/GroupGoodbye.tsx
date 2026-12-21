/**
 * GroupGoodbye — 1.x 에서 그룹 공간을 쓰던 사람에게 한 번만 보이는 안내(2.0 단계 I · LEAD 12-20 «그룹 공간은 안내 후 삭제»).
 *
 * «그룹 공간은 이제 없어요 · 내 일정은 그대로» 한 장. 닫으면 이 휴대폰에서는 다시 뜨지 않는다.
 * 그룹 공간이 서버에서 지워지고 나면 아무에게도 뜨지 않는다 → 그때 이 파일을 지운다.
 */
import { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { CrayonPerk, CrayonPerks, PERK_FILL } from '@/components/couple/CrayonPerk';
import { CrayonSheet } from '@/components/couple/CrayonSheet';
import { CRAYON, CRAYON_DISPLAY_FONT } from '@/constants/coupleTheme';
import { isInGroupSpace } from '@/services/coupleService';
import { useAuthStore } from '@/stores/authStore';

/** 봤다는 기록(+ 사용자 id) */
const SEEN_PREFIX = '@uriharu/group-goodbye/';

export function GroupGoodbye() {
  const { t } = useTranslation();
  const userId = useAuthStore((s) => s.user?.id);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!userId) return undefined;
    let alive = true;
    void (async () => {
      if (await AsyncStorage.getItem(SEEN_PREFIX + userId)) return;
      // 못 읽으면(오프라인) 다음에 열 때 다시 본다
      if (await isInGroupSpace().catch(() => false) && alive) setVisible(true);
    })();
    return () => { alive = false; };
  }, [userId]);

  const close = () => {
    setVisible(false);
    if (userId) void AsyncStorage.setItem(SEEN_PREFIX + userId, '1');
  };

  return (
    <CrayonSheet visible={visible} onClose={close} testID="group-goodbye">
      <Text style={styles.title}>{t('couple.gg_title')}</Text>
      <CrayonPerks>
        <CrayonPerk seed={101} fill={PERK_FILL.sky} label={t('couple.end_perk_mine')} icon="calendar-outline" />
        <CrayonPerk seed={102} fill={PERK_FILL.pink} label={t('couple.gg_two')} icon="heart-outline" />
      </CrayonPerks>
      <CrayonButton label={t('common.ok')} onPress={close} testID="group-goodbye-ok" />
    </CrayonSheet>
  );
}

const styles = StyleSheet.create({
  title: { fontFamily: CRAYON_DISPLAY_FONT, fontSize: 26, color: CRAYON.ink, textAlign: 'center' },
});
