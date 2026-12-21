/** useLocationTitle — «우리 사이 3.2km» 한 줄(홈 카드·위치 화면 제목이 같은 말을 하게) */
import { useTranslation } from 'react-i18next';
import { distanceMeters, formatDistance, NEAR_M } from '@/lib/coupleLocation';
import type { SharedLocation } from '@/services/coupleLocationService';

/** @returns 둘 다 = 거리 · 상대만 = «○○님 위치» · 나만 = «내 위치를 보여 주는 중» · 첫 위치 전 = «찾는 중» */
export function useLocationTitle(mine: SharedLocation, partner: SharedLocation, partnerName: string): string {
  const { t } = useTranslation();
  if (mine?.point && partner?.point) {
    const meters = distanceMeters(mine.point, partner.point);
    return meters <= NEAR_M ? t('couple.loc_near') : t('couple.loc_apart', { distance: formatDistance(meters) });
  }
  if (partner) return partner.point ? t('couple.loc_partner_at', { name: partnerName }) : t('couple.loc_finding');
  return mine?.point ? t('couple.loc_mine_only') : t('couple.loc_finding');
}
