/** usePairNames — 놀이 화면에 쓸 두 사람 이름. 아직 상대가 없으면 «상대»로 부른다 */
import { useTranslation } from 'react-i18next';
import { useAuthStore } from '@/stores/authStore';
import { useCoupleStore } from '@/stores/coupleStore';

/** @returns [나, 상대] */
export function usePairNames(): readonly [string, string] {
  const { t } = useTranslation();
  const me = useAuthStore((s) => s.user);
  const partner = useCoupleStore((s) => s.couple?.partner);
  return [me?.nickname || t('couple.me'), partner?.nickname || t('couple.q_partner_default')];
}
