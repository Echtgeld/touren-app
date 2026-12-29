import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';
import { useMemo } from 'react';

import { ZOOM_COLOR } from '@/components/ZoomFoot';
import { gradeLines } from '@/lib/geo';
import { useColors } from '@/theme/colors';

type Point = { d: number; lon: number; lat: number };
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

/**
 * Route in den Steigungsfarben des Höhenprofils, der gezoomte Bereich mit farbigem Rand.
 * Immer einbauen und nur mit `active` schalten: Auf dem iPhone liegt eine später eingefügte Ebene sonst über Gipfeln und Cursor.
 */
export function GradeLayer({ active, points, grades, range }: { active: boolean; points: Point[]; grades: (string | null)[]; range: [number, number] | null }) {
  const c = useColors();
  const lines = useMemo(() => (active ? gradeLines(points, grades, c.elevation) : EMPTY), [active, points, grades, c.elevation]);
  const part = useMemo<GeoJSON.FeatureCollection>(() => {
    if (!active || !range) return EMPTY;
    return gradeLines(points.filter((q) => q.d >= range[0] && q.d <= range[1]), [], ZOOM_COLOR);
  }, [active, points, range]);
  const round = { 'line-cap': 'round', 'line-join': 'round' } as const;
  return (
    <>
      <GeoJSONSource id="steigung-rand" data={lines}>
        <Layer id="steigung-rand-linie" type="line" layout={round} paint={{ 'line-color': '#ffffff', 'line-width': 9 }} />
      </GeoJSONSource>
      <GeoJSONSource id="steigung-bereich" data={part}>
        <Layer id="steigung-bereich-weiss" type="line" layout={round} paint={{ 'line-color': '#ffffff', 'line-width': 14 }} />
        <Layer id="steigung-bereich-linie" type="line" layout={round} paint={{ 'line-color': ZOOM_COLOR, 'line-width': 11 }} />
      </GeoJSONSource>
      <GeoJSONSource id="steigung" data={lines}>
        <Layer id="steigung-linie" type="line" layout={round} paint={{ 'line-color': ['get', 'farbe'], 'line-width': 5 }} />
      </GeoJSONSource>
    </>
  );
}
