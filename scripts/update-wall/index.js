/**
 * 옛 앱(1.5.0~2.0.1)에 OTA 로 보내는 묶음의 시작점 — 업데이트 화면 하나뿐이다.
 * 앱의 index.js 대신 쓴다(publish.sh 가 바꿔 끼운다). 새 앱의 코드를 옛 앱에 넣으면
 * 없는 네이티브 부품 때문에 꺼질 수 있어 따로 둔다.
 */
/* global Intl */
import { createElement } from 'react';
import { registerRootComponent } from 'expo'; // 업데이트로 받은 그림을 찾아 주는 준비까지 한다(빠지면 그림이 안 보인다)
import { UpdateWall } from '@/components/common/UpdateWall';

/** 기기 언어(앱 안에서 고른 언어는 옛 앱마다 저장 자리가 달라 읽지 않는다) */
const language = Intl.DateTimeFormat().resolvedOptions().locale;

function Wall() {
  return createElement(UpdateWall, { language });
}
registerRootComponent(Wall);
