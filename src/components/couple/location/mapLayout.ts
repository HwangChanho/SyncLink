/** mapLayout — 휴대폰·웹 지도(LiveMap · LiveMap.web)가 함께 쓰는 배치 값. */

/** 핀을 눌렀을 때 다가가는 배율 — 동네 이름과 골목이 보인다 */
export const HOOD_ZOOM = 15.5;

/** 위치 화면에서 아래 종이가 지도를 덮는 높이 — 출처 줄을 그 위로 올린다 */
export const PANEL_OVERLAP = 24;

/**
 * 두 사람을 맞춰 보일 때 둘레에 남길 자리. 핀이 잘리지 않고, 움직이는 지도에선 단추·아래 종이에도 안 가린다.
 * @param pin - 핀 지름
 * @param interactive - 확대 단추가 있는 지도인가
 */
export function mapPadding(pin: number, interactive: boolean) {
  const edge = pin / 2 + 16;
  return interactive
    ? { top: edge, right: edge + 60, bottom: edge + PANEL_OVERLAP, left: edge }
    : { top: edge, right: edge, bottom: edge, left: edge };
}
