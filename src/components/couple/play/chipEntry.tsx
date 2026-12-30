/** 놀이 목록의 칩 테이블 줄과 그 화면. 앱에는 2.2.3 부터 나간다 — 양 스토어 등급 답변(모의 도박)을 바꾼 버전이다. */
import '@/lib/chipText';
import type { ReactElement } from 'react';
import type { Href } from 'expo-router';
import { Chip } from './Chip';

export { ChipGame as ChipScreen } from './ChipGame';

/** 놀이 목록의 한 줄 — label·sub 는 번역 키 */
export interface PlayGame { key: string; path: Href; icon: ReactElement; label: string; sub: string }

export const CHIP_ENTRY: PlayGame = {
  key: 'chips', path: '/couple/play/chips', icon: <Chip kind={1} label="" size={36} />, label: 'couple.pl_chips', sub: 'couple.pl_chips_sub',
};
