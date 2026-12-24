/**
 * MyNameSheet — 연결하기 전에 «상대에게 보일 이름»을 한 번 묻는 시트. 앱 뿌리에 하나만 둔다(myNameStore 가 연다).
 */
import { useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { CrayonInputSheet } from '@/components/couple/CrayonInputSheet';
import { saveMyName, useMyNameStore } from '@/stores/myNameStore';

export function MyNameSheet() {
  const { t } = useTranslation();
  const visible = useMyNameStore((s) => s.waiting !== null);
  const finish = useMyNameStore((s) => s.finish);
  /** 저장하고 닫히는 것인지(아니면 바깥을 눌러 닫은 것) */
  const saved = useRef(false);

  return (
    <CrayonInputSheet
      visible={visible}
      title={t('couple.my_name_placeholder')}
      placeholder={t('couple.my_name')}
      maxLength={20}
      onSave={async (value) => { saved.current = await saveMyName(value); return saved.current; }}
      onClose={() => { finish(saved.current); saved.current = false; }}
      testID="my-name-sheet"
      inputTestID="my-name-input"
      saveTestID="my-name-save"
    />
  );
}
