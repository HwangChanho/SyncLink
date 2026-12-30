/**
 * SwitchPartnerSheet — 보고 있는 상대 바꾸기 + 새 상대 부르기(097). 홈의 이름과 내 정보의 «상대» 줄에서 연다.
 */
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CrayonButton } from '@/components/couple/CrayonButton';
import { PartnerSheet } from '@/components/couple/PartnerSheet';
import { useCoupleCall } from '@/hooks/useCoupleCall';
import { useCoupleStore } from '@/stores/coupleStore';
import { needsMyName, SHEET_CLOSE_MS } from '@/stores/myNameStore';
import { withWait } from '@/stores/waitStore';

export function SwitchPartnerSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const couples = useCoupleStore((s) => s.couples);
  const currentId = useCoupleStore((s) => s.couple?.spaceId ?? null);
  const selectCouple = useCoupleStore((s) => s.selectCouple);
  const call = useCoupleCall();
  const [calling, setCalling] = useState(false);

  /** 시트를 연 채로 보낸다 — iOS 는 시트가 닫히는 중에 공유 창을 못 띄운다 */
  const invite = async () => {
    // 이름부터 물어야 하면 이 시트를 먼저 내린다 — 시트 위에 이름 시트를 겹쳐 띄울 수 없다
    if (await needsMyName()) {
      onClose();
      setTimeout(() => { void call(); }, SHEET_CLOSE_MS);
      return;
    }
    setCalling(true);
    const sent = await call().finally(() => setCalling(false));
    if (sent) onClose();
  };

  return (
    <PartnerSheet
      visible={visible}
      onClose={onClose}
      title={t('couple.partners')}
      couples={couples}
      selectedId={currentId}
      onSelect={(id) => { onClose(); void withWait(() => selectCouple(id)); }}
      testID="couple-partners"
    >
      <CrayonButton label={t('couple.partner_new')} onPress={() => { void invite(); }} loading={calling} testID="couple-partners-new" />
    </PartnerSheet>
  );
}
