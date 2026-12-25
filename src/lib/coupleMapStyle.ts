/**
 * coupleMapStyle — 둘의 위치 지도의 모양(MapLibre 스타일).
 *
 * 지도 자료 = OpenFreeMap(OpenStreetMap · OpenMapTiles 규격, 가입·열쇠 없음). 색은 크레용 낙서 지도와 같은 값.
 * 어디인지 알아보는 것이 목적이라 동네·역·길 이름을 크게 두고, 가게 이름은 가까이서만 보인다.
 */
import type { StyleSpecification } from '@maplibre/maplibre-react-native';
import { CRAYON } from '@/constants/coupleTheme';

const GROUND = '#F2EADC';
const ROAD = '#FFFDF6';
const ROAD_EDGE = '#DDD0BA';
const WATER = '#BFDCEB';
const PARK = '#D5E5C6';
const BUILDING = '#E9DECB';
const RAIL = '#C9BBA6';

/** 지도에 꼭 적어야 하는 출처 */
export const MAP_CREDIT = 'OpenFreeMap © OpenMapTiles © OpenStreetMap';

type Layer = StyleSpecification['layers'][number];
type Expression = ['match', ...unknown[]];

/** 확대할수록 굵어지는 선 굵기(두 배 확대마다 약 1.6배) */
const width = (at10: number, at18: number) => ['interpolate', ['exponential', 1.6], ['zoom'], 10, at10, 18, at18];
/** 길 등급 고르기 */
const roads = (...classes: string[]): Expression => ['match', ['get', 'class'], classes, true, false];

/**
 * 앱 언어의 이름. 그 언어 이름이 없으면 현지 이름을 쓴다.
 * @param language - 앱 언어('ko' · 'en' · 'ja' · 'zh')
 */
function nameField(language: string): unknown[] {
  const code = language.slice(0, 2);
  return ['coalesce', ['get', `name:${code}`], ...(code === 'en' ? [['get', 'name:latin']] : []), ['get', 'name']];
}

/**
 * 지도 스타일을 만든다.
 * @param language - 앱 언어. 지명을 이 언어로 적는다
 */
export function coupleMapStyle(language: string): StyleSpecification {
  const source = 'openmaptiles';
  const line = (id: string, filter: Expression, color: string, w: unknown, minzoom = 0) => ({
    id, type: 'line', source, 'source-layer': 'transportation', filter, minzoom,
    layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': color, 'line-width': w },
  });
  const fill = (id: string, layer: string, color: string, filter?: Expression) => ({
    id, type: 'fill', source, 'source-layer': layer, ...(filter && { filter }), paint: { 'fill-color': color },
  });
  /** 이름표 — 바탕색 테두리를 둘러 길 위에서도 읽힌다 */
  const label = (id: string, layer: string, filter: unknown[], size: unknown, options: { minzoom?: number; maxzoom?: number; color?: string; bold?: boolean; layout?: object } = {}) => ({
    id, type: 'symbol', source, 'source-layer': layer, filter, minzoom: options.minzoom ?? 0, maxzoom: options.maxzoom ?? 24,
    layout: { 'text-field': nameField(language), 'text-font': [options.bold ? 'Noto Sans Bold' : 'Noto Sans Regular'], 'text-size': size, 'text-max-width': 8, ...options.layout },
    paint: { 'text-color': options.color ?? CRAYON.ink, 'text-halo-color': GROUND, 'text-halo-width': 1.6 },
  });
  const minor = roads('minor', 'service', 'track');
  const middle = roads('secondary', 'tertiary');
  const major = roads('motorway', 'trunk', 'primary');

  const layers = [
    { id: 'ground', type: 'background', paint: { 'background-color': GROUND } },
    fill('green', 'landcover', PARK, ['match', ['get', 'class'], ['wood', 'grass'], true, false]),
    fill('park', 'park', PARK),
    fill('water', 'water', WATER),
    { id: 'river', type: 'line', source, 'source-layer': 'waterway', paint: { 'line-color': WATER, 'line-width': width(1, 8) } },
    { ...fill('building', 'building', BUILDING), minzoom: 14 },
    line('minor-edge', minor, ROAD_EDGE, width(0.6, 17), 13),
    line('middle-edge', middle, ROAD_EDGE, width(1.6, 25), 9),
    line('major-edge', major, ROAD_EDGE, width(2.4, 32), 6),
    line('path', roads('path'), ROAD, width(0.4, 5), 14.5),
    line('minor', minor, ROAD, width(0.3, 14), 13),
    line('middle', middle, ROAD, width(0.9, 21), 9),
    line('major', major, ROAD, width(1.6, 28), 6),
    line('rail', roads('rail', 'transit'), RAIL, width(0.8, 4), 11),
    label('road-name', 'transportation_name', roads('motorway', 'trunk', 'primary', 'secondary', 'tertiary'), 12, { minzoom: 13, color: CRAYON.inkSub, layout: { 'symbol-placement': 'line' } }),
    label('street-name', 'transportation_name', roads('minor', 'service'), 12, { minzoom: 15.5, color: CRAYON.inkSub, layout: { 'symbol-placement': 'line' } }),
    label('place-name', 'poi', ['<', ['get', 'rank'], 15], 12, { minzoom: 16, color: CRAYON.inkSub }),
    label('station', 'poi', ['all', ['==', ['get', 'class'], 'railway'], ['match', ['get', 'subclass'], ['station', 'subway', 'halt'], true, false]], 13, { minzoom: 12.5, color: '#3F7394', bold: true }),
    // 동네(동·리·마을) — 이 지도의 주인공이라 다른 이름보다 먼저 자리를 잡는다(뒤에 있을수록 먼저)
    label('hood', 'place', ['match', ['get', 'class'], ['suburb', 'quarter', 'neighbourhood', 'village', 'hamlet', 'borough'], true, false], ['interpolate', ['linear'], ['zoom'], 11, 12, 16, 17], { minzoom: 10.5, bold: true }),
    label('town', 'place', ['==', ['get', 'class'], 'town'], ['interpolate', ['linear'], ['zoom'], 7, 12, 13, 17], { minzoom: 7, maxzoom: 15, bold: true }),
    label('city', 'place', ['==', ['get', 'class'], 'city'], ['interpolate', ['linear'], ['zoom'], 4, 12, 11, 19], { minzoom: 3, maxzoom: 13, bold: true }),
    label('country', 'place', ['==', ['get', 'class'], 'country'], 15, { maxzoom: 6, bold: true }),
  ];
  return {
    version: 8,
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    sources: { [source]: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' } },
    // 식(표현식)을 함수로 조립하면 튜플 타입이 풀려서 여기서 한 번 맞춘다 — 모양은 지도가 켜질 때 검사된다
    layers: layers as unknown as Layer[],
  };
}
