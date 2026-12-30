/**
 * 놀이 목록의 칩 테이블 줄과 그 화면. null = 이 플랫폼에는 칩 테이블이 없다.
 * 휴대폰 앱은 스토어 연령 등급 답변(모의 도박)을 먼저 정해야 해서 아직 넣지 않는다 — 웹만 chipEntry.web.tsx 가 줄을 준다.
 * 확장자를 .ts 로 바꾸면 웹에서도 이 파일이 먼저 잡힌다.
 * 화면 폴더(app/)에는 .web.tsx 를 두지 않는다 — expo-router 가 앱 묶음에도 넣는다(12-30 묶음으로 확인).
 * 앱에도 낼 때: chipEntry.web.tsx 내용을 이 파일로 옮긴다.
 */
import type { ReactElement } from 'react';
import { Redirect, type Href } from 'expo-router';

/** 놀이 목록의 한 줄 — label·sub 는 번역 키 */
export interface PlayGame { key: string; path: Href; icon: ReactElement; label: string; sub: string }

export const CHIP_ENTRY: PlayGame | null = null;

/** 앱에서 주소로 들어오면 목록으로 */
export const ChipScreen = () => <Redirect href="/couple/play" />;
