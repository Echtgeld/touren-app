import { GeoJSONSource, Layer } from '@maplibre/maplibre-react-native';
import { useMemo } from 'react';

import { gradeLines } from '@/lib/geo';
import { useColors } from '@/theme/colors';

type Point = { d: number; lon: number; lat: number };
const EMPTY: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };
const NONE: (string | null)[] = [];

/** So blass ist die übrige Route, solange ein Bereich gezoomt ist (gleich auf allen Karten) */
export const FADED = 0.3;

/**
 * Route in den Farben von Steigung oder Tempo (`bands`, ohne = einfarbig blau). Ist im Diagramm ein Bereich gezoomt,
 * behält er seine Farben und der Rest wird blass.
 * Immer einbauen und nur mit `active` schalten: Auf dem iPhone liegt eine später eingefügte Ebene sonst über Gipfeln und Cursor.
 */
export function GradeLayer({ active, points, bands, range }: { active: boolean; points: Point[]; bands: (string | null)[] | null; range: [number, number] | null }) {
  const c = useColors();
  const flat = bands ? c.elevation : c.track;
  const lines = useMemo(() => (active ? gradeLines(points, bands ?? NONE, flat) : EMPTY), [active, points, bands, flat]);
  // In einem Stück, damit sich blasse Enden nicht zu dunkleren Punkten überlagern
  const casing = useMemo(() => (active ? gradeLines(points, NONE, flat) : EMPTY), [active, points, flat]);
  const part = useMemo(() => {
    if (!active || !range) return EMPTY;
    const inside = points.map((q, i) => ({ q, band: bands?.[i] ?? null })).filter(({ q }) => q.d >= range[0] && q.d <= range[1]);
    return gradeLines(inside.map((x) => x.q), inside.map((x) => x.band), flat);
  }, [active, points, bands, range, flat]);
  const opacity = range ? FADED : 1;
  const round = { 'line-cap': 'round', 'line-join': 'round' } as const;
  return (
    <>
      <GeoJSONSource id="steigung-rand" data={casing}>
        <Layer id="steigung-rand-linie" type="line" layout={round} paint={{ 'line-color': '#ffffff', 'line-width': 9, 'line-opacity': opacity }} />
      </GeoJSONSource>
      <GeoJSONSource id="steigung" data={lines}>
        <Layer id="steigung-linie" type="line" layout={{ 'line-cap': range ? 'butt' : 'round', 'line-join': 'round' }} paint={{ 'line-color': ['get', 'farbe'], 'line-width': 5, 'line-opacity': opacity }} />
      </GeoJSONSource>
      <GeoJSONSource id="steigung-bereich" data={part}>
        <Layer id="steigung-bereich-rand" type="line" layout={round} paint={{ 'line-color': '#ffffff', 'line-width': 9 }} />
        <Layer id="steigung-bereich-linie" type="line" layout={round} paint={{ 'line-color': ['get', 'farbe'], 'line-width': 5 }} />
      </GeoJSONSource>
    </>
  );
}
