/** ddayIcons — 디데이에 붙이는 그림. 이름은 DB(anniversaries.icon)에 그대로 저장되므로 바꾸거나 빼지 않는다(더하기만). */
import { CRAYON } from '@/constants/coupleTheme';

/** 그림 이름 → 동그라미 바탕색. 이름은 모두 Ionicons 의 것 */
export const DDAY_ICONS = {
  heart: CRAYON.coral,
  gift: CRAYON.butter,
  airplane: CRAYON.sky,
  restaurant: CRAYON.butter,
  'musical-notes': CRAYON.sky,
  school: CRAYON.envelopeFlap,
  home: CRAYON.butter,
  star: CRAYON.coral,
} as const;

export type DdayIcon = keyof typeof DDAY_ICONS;

/** 저장된 이름 → 아는 그림. 새 앱이 더한 그림을 옛 앱이 만나면 하트 */
export const toDdayIcon = (name: string | null | undefined): DdayIcon =>
  name && Object.hasOwn(DDAY_ICONS, name) ? (name as DdayIcon) : 'heart';
