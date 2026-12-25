/**
 * LiveMap(웹) — 진짜 지도 위 두 사람. 휴대폰의 LiveMap.tsx 와 같은 모양·같은 동작이고, 지도 부품만 maplibre-gl 이다.
 * 지도 부품은 무거워서(약 800KB) 지도를 볼 때만 내려받는다. 못 받으면 낙서 지도를 대신 보인다.
 */
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { createPortal } from 'react-dom';
import { useTranslation } from 'react-i18next';
import type { GeoJSONSource, Map as MapLibreMap, Marker } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Text } from '@/components/common/AppText';
import { CRAYON } from '@/constants/coupleTheme';
import { distanceMeters, mapBounds, NEAR_M, type SharedPoint } from '@/lib/coupleLocation';
import { coupleMapStyle, MAP_CREDIT } from '@/lib/coupleMapStyle';
import { logError } from '@/lib/errorLogger';
import { CoupleMap, PinFace } from './CoupleMap';
import type { LiveMapProps } from './LiveMap';
import { MapButtons } from './MapButtons';
import { HOOD_ZOOM, mapPadding, PANEL_OVERLAP } from './mapLayout';

type Who = 'me' | 'partner';

export function LiveMap(props: LiveMapProps) {
  const { me, partner, myName, partnerName, pin, interactive = true } = props;
  const { i18n } = useTranslation();
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibreMap | null>(null);
  const [failed, setFailed] = useState(false);
  const markers = useRef<Partial<Record<Who, Marker>>>({});
  /** 핀을 그려 넣을 자리 — 지도가 옮기고, 그림은 리액트가 그린다 */
  const [slots] = useState<Record<Who, HTMLDivElement>>(() => ({ me: document.createElement('div'), partner: document.createElement('div') }));

  const points = [me, partner].filter((p): p is SharedPoint => p !== null);
  const latest = useRef({ me, partner, points });
  latest.current = { me, partner, points };
  const padding = mapPadding(pin, interactive);

  // 지도 만들기 — 언어가 바뀌면 지명도 바뀌므로 새로 만든다
  useEffect(() => {
    let alive = true;
    let made: MapLibreMap | null = null;
    void import('maplibre-gl').then(({ default: gl }) => {
      if (!alive || !box.current || latest.current.points.length === 0) return;
      made = new gl.Map({
        container: box.current,
        style: coupleMapStyle(i18n.language) as never,
        bounds: mapBounds(latest.current.points),
        fitBoundsOptions: { padding },
        interactive,
        attributionControl: false,
        dragRotate: false,
        pitchWithRotate: false,
      });
      made.touchZoomRotate.disableRotation();
      if (interactive) {
        made.addControl(new gl.AttributionControl({ compact: true }), 'bottom-left');
        const corner = box.current.querySelector<HTMLElement>('.maplibregl-ctrl-bottom-left');
        // 좁은 화면에서는 출처가 두 줄이 되어도 오른쪽 단추를 덮지 않게 한다
        if (corner) { corner.style.bottom = `${PANEL_OVERLAP}px`; corner.style.right = '64px'; }
      }
      markers.current = {};
      (['me', 'partner'] as const).forEach((who) => {
        markers.current[who] = new gl.Marker({ element: slots[who] });
        slots[who].onclick = () => {
          const at = latest.current[who];
          if (interactive && at) made?.easeTo({ center: [at.lng, at.lat], zoom: HOOD_ZOOM, duration: 500 });
        };
      });
      setMap(made);
    }).catch((error: unknown) => {
      void logError({ context: 'location.map', error });
      if (alive) setFailed(true);
    });
    return () => { alive = false; made?.remove(); setMap(null); };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 위치가 바뀔 때마다 지도를 새로 만들면 보던 자리를 잃는다(아래에서 핀만 옮긴다)
  }, [i18n.language, interactive, slots]);

  // 핀과 둘 사이 점선을 새 위치로
  useEffect(() => {
    if (!map) return undefined;
    const aside = me && partner && distanceMeters(me, partner) <= NEAR_M ? pin * 0.42 : 0;
    ([['me', me, -aside], ['partner', partner, aside]] as const).forEach(([who, at, x]) => {
      const marker = markers.current[who];
      if (!marker) return;
      if (at) marker.setLngLat([at.lng, at.lat]).setOffset([x, 0]).addTo(map);
      else marker.remove();
    });
    const draw = () => {
      const data = { type: 'Feature' as const, properties: {}, geometry: { type: 'LineString' as const, coordinates: me && partner ? [[me.lng, me.lat], [partner.lng, partner.lat]] : [] } };
      const source = map.getSource<GeoJSONSource>('between');
      if (source) { source.setData(data); return; }
      map.addSource('between', { type: 'geojson', data });
      map.addLayer({ id: 'between-line', type: 'line', source: 'between', layout: { 'line-cap': 'round' }, paint: { 'line-color': CRAYON.coral, 'line-width': 3.5, 'line-dasharray': [0.5, 2.4] } });
    };
    // 선이 이미 있으면 바로 고친다 — isStyleLoaded 는 지도 조각을 받는 중에도 false 이고 load 는 한 번만 온다
    if (map.getSource('between') || map.isStyleLoaded()) { draw(); return undefined; }
    map.once('load', draw);
    return () => { map.off('load', draw); };
  }, [map, me, partner, pin]);

  // 손으로 움직일 수 없는 홈 카드는 새 자리에 다시 맞춘다
  const spots = JSON.stringify(points.map((p) => [p.lng, p.lat]));
  useEffect(() => {
    if (map && !interactive && latest.current.points.length > 0) map.fitBounds(mapBounds(latest.current.points), { padding: mapPadding(pin, false), duration: 0 });
  }, [map, interactive, spots, pin]);

  // 화면 읽기 — 이름을 안 주면 지도 부품이 «Map marker»라고 읽는다
  useEffect(() => {
    ([['me', myName], ['partner', partnerName]] as const).forEach(([who, name]) => {
      slots[who].setAttribute('aria-label', name);
      slots[who].setAttribute('role', interactive ? 'button' : 'img');
    });
  }, [slots, myName, partnerName, interactive]);

  if (failed) return <CoupleMap me={me} partner={partner} myName={myName} partnerName={partnerName} pin={pin} />;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents={interactive ? 'auto' : 'none'}>
      <div ref={box} style={{ position: 'absolute', inset: 0, backgroundColor: '#F2EADC' }} />
      {map && createPortal(<PinFace name={myName} color={CRAYON.butter} size={pin} />, slots.me)}
      {map && createPortal(<PinFace name={partnerName} color={CRAYON.sky} size={pin} />, slots.partner)}
      {interactive
        ? <MapButtons onZoom={(step) => map?.zoomTo(map.getZoom() + step, { duration: 250 })} onFit={() => map?.fitBounds(mapBounds(points), { padding, duration: 500 })} />
        : <Text style={styles.credit}>{MAP_CREDIT}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  credit: { position: 'absolute', left: 8, bottom: 4, fontSize: 9, color: CRAYON.inkSub },
});
