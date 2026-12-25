/**
 * LiveMap — 진짜 지도 위 두 사람(휴대폰). 웹은 LiveMap.web.tsx.
 *
 * 처음에는 두 사람이 다 들어오게 맞추고, 그 뒤 위치가 새로 와도 보고 있던 자리를 옮기지 않는다(핀만 움직인다).
 * 손으로 움직일 수 없는 홈 카드만 새 자리에 다시 맞춘다.
 * 핀을 누르면 그 사람 동네로 다가간다. 크기는 부모가 정한다(부모를 꽉 채운다).
 * 지도 자료를 못 받으면 종이색 바탕에 핀만 보인다.
 */
import { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { Camera, GeoJSONSource, Layer, Map as MapLibreMap, Marker, type CameraRef, type MapRef } from '@maplibre/maplibre-react-native';
import { useTranslation } from 'react-i18next';
import { Text } from '@/components/common/AppText';
import { CRAYON } from '@/constants/coupleTheme';
import { distanceMeters, mapBounds, NEAR_M, type SharedPoint } from '@/lib/coupleLocation';
import { coupleMapStyle, MAP_CREDIT } from '@/lib/coupleMapStyle';
import { PinFace } from './CoupleMap';
import { MapButtons } from './MapButtons';
import { HOOD_ZOOM, mapPadding, PANEL_OVERLAP } from './mapLayout';

export interface LiveMapProps {
  me: SharedPoint | null;
  partner: SharedPoint | null;
  myName: string;
  partnerName: string;
  /** 핀 지름 */
  pin: number;
  /** false = 그림처럼 보기만(홈 카드 — 누르면 카드가 눌린다) */
  interactive?: boolean;
}

export function LiveMap({ me, partner, myName, partnerName, pin, interactive = true }: LiveMapProps) {
  const { i18n } = useTranslation();
  const map = useRef<MapRef>(null);
  const camera = useRef<CameraRef>(null);
  const mapStyle = useMemo(() => coupleMapStyle(i18n.language), [i18n.language]);

  const points = [me, partner].filter((p): p is SharedPoint => p !== null);
  const padding = mapPadding(pin, interactive);
  /** 지금 지도가 맞춰진 자리 — 첫 자리는 Camera 의 initialViewState 가 맞춘다 */
  const spots = JSON.stringify(points.map((p) => [p.lng, p.lat]));
  const fitted = useRef(spots);
  useEffect(() => {
    if (interactive || points.length === 0 || fitted.current === spots) return;
    fitted.current = spots;
    camera.current?.fitBounds(mapBounds(points), { padding, duration: 0 });
  });

  if (points.length === 0) return null;
  const both = me && partner;
  // 붙어 있으면 핀이 완전히 겹친다 — 반지름만큼 옆으로 비켜 둘 다 보이게
  const aside = both && distanceMeters(me, partner) <= NEAR_M ? pin * 0.42 : 0;

  const zoom = async (step: 1 | -1) => {
    const now = await map.current?.getZoom();
    if (now !== undefined) camera.current?.zoomTo(now + step, { duration: 250 });
  };
  const goTo = (at: SharedPoint) => camera.current?.easeTo({ center: [at.lng, at.lat], zoom: HOOD_ZOOM, duration: 500 });

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={interactive ? 'auto' : 'none'}>
      <MapLibreMap
        ref={map}
        style={styles.fill}
        mapStyle={mapStyle}
        logo={false}
        compass={false}
        attribution={interactive}
        attributionPosition={{ bottom: PANEL_OVERLAP + 8, left: 8 }}
        touchRotate={false}
        touchPitch={false}
        // 스크롤되는 홈 카드 안에서는 surface 가 둥근 모서리를 넘는다
        androidView={interactive ? 'surface' : 'texture'}
      >
        <Camera ref={camera} initialViewState={{ bounds: mapBounds(points), padding }} />
        {both && (
          <GeoJSONSource id="between" data={{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[me.lng, me.lat], [partner.lng, partner.lat]] } }}>
            <Layer id="between-line" type="line" layout={{ 'line-cap': 'round' }} paint={{ 'line-color': CRAYON.coral, 'line-width': 3.5, 'line-dasharray': [0.5, 2.4] }} />
          </GeoJSONSource>
        )}
        {me && (
          <Marker lngLat={[me.lng, me.lat]} offset={[-aside, 0]} onPress={() => goTo(me)}>
            <PinFace name={myName} color={CRAYON.butter} size={pin} />
          </Marker>
        )}
        {partner && (
          <Marker lngLat={[partner.lng, partner.lat]} offset={[aside, 0]} onPress={() => goTo(partner)}>
            <PinFace name={partnerName} color={CRAYON.sky} size={pin} />
          </Marker>
        )}
      </MapLibreMap>
      {interactive
        ? <MapButtons onZoom={(step) => { void zoom(step); }} onFit={() => camera.current?.fitBounds(mapBounds(points), { padding, duration: 500 })} />
        : <Text style={styles.credit}>{MAP_CREDIT}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  credit: { position: 'absolute', left: 8, bottom: 4, fontSize: 9, color: CRAYON.inkSub },
});
