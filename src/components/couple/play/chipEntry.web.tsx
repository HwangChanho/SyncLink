/** 웹의 칩 테이블 줄과 화면(chipEntry.tsx 설명 참고) */
import '@/lib/chipText';
import { Chip } from './Chip';
import type { PlayGame } from './chipEntry';

export { ChipGame as ChipScreen } from './ChipGame';

export const CHIP_ENTRY: PlayGame | null = {
  key: 'chips', path: '/couple/play/chips', icon: <Chip kind={1} label="" size={36} />, label: 'couple.pl_chips', sub: 'couple.pl_chips_sub',
};
