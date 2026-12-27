import { GeoJSONSource, Layer, Marker } from '@maplibre/maplibre-react-native';
import { Mountain } from 'lucide-react-native';
import { useMemo } from 'react';
import { View } from 'react-native';

import { meters } from '@/lib/format';
import { thinPeaks } from '@/lib/peakMap';
import { type Peak, peaksInBounds, type PeakVisit } from '@/lib/peaks';
import { getDefault } from '@/lib/defaults';

const PEAK_BROWN = '#8A5A2B';
/** Darunter wären es zu viele Gipfel */
const MIN_ZOOM = 10;

/**
 * Schrift für Gipfelnamen nach der Einstellung „Gipfelnamen“, null = keine Namen.
 * Erwartet je Punkt `label` und `rang` (kleiner = behält bei Platzmangel seinen Namen).
 */
export function peakNameStyle(offset: unknown = [0, 0.6]) {
  const names = getDefault('peakNames');
  if (names === 'aus') return null;
  return {
    type: 'symbol',
    layout: {
      'text-field': ['get', 'label'],
      'text-font': ['Noto Sans Regular'],
      'text-size': 12,
      'text-offset': offset,
      'text-anchor': 'top',
      'text-optional': true,
      'text-allow-overlap': names === 'immer',
      'text-ignore-placement': names === 'immer',
      'symbol-sort-key': ['get', 'rang'],
    } as never,
    paint: { 'text-color': '#5A3A1B', 'text-halo-color': '#ffffff', 'text-halo-width': 1.5 },
  } as const;
}

export const peakLabel = (p: Pick<Peak, 'name' | 'ele'>) => (p.ele != null ? `${p.name}\n${meters(p.ele)}` : p.name);

export type PeakArea = { bounds: [number, number, number, number]; zoom: number };

/**
 * Bereich, für den die Gipfel geladen werden: der Ausschnitt mit Rand. Bleibt gleich, solange die Karte
 * darin liegt. Beim Aufzeichnen folgt sie dem Standort, sonst würden die Gipfel alle paar Meter neu geladen.
 */
export function peakArea(prev: PeakArea | null, b: PeakArea['bounds'], z: number): PeakArea {
  const zoom = Math.floor(z * 2) / 2;
  const [w, s, e, n] = b;
  if (prev && prev.zoom === zoom && w >= prev.bounds[0] && s >= prev.bounds[1] && e <= prev.bounds[2] && n <= prev.bounds[3]) return prev;
  const dx = (e - w) / 2;
  const dy = (n - s) / 2;
  return { zoom, bounds: [w - dx, s - dy, e + dx, n + dy] };
}

const NONE: Peak[] = [];

/** Gipfel mit Namen und Höhe auf der Karte (aus der eingebauten Liste, ohne Internet), erreichte mit Berg-Symbol */
export function PeakLayer({ area, more = NONE, reached, onPress }: { /** alle Gipfel in diesem Bereich */ area?: PeakArea | null; /** oder genau diese, z. B. neben einer Tour */ more?: Peak[]; reached: PeakVisit[]; /** erreichter Gipfel angetippt */ onPress?: (p: PeakVisit) => void }) {
  const data = useMemo<GeoJSON.FeatureCollection>(() => {
    const done = new Set(reached.map((p) => p.id));
    const near = (area && area.zoom >= MIN_ZOOM ? thinPeaks(peaksInBounds(area.bounds, 400), area.zoom) : more).filter((p) => !done.has(p.id));
    return {
      type: 'FeatureCollection',
      // Erreichte zuerst: Bei Platzmangel behalten sie ihren Namen
      features: [...reached, ...near].map((p, i) => ({
        type: 'Feature',
        properties: { label: peakLabel(p), rang: i, da: done.has(p.id) },
        geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
      })),
    };
  }, [area, more, reached]);
  const names = peakNameStyle(['case', ['get', 'da'], ['literal', [0, 1.3]], ['literal', [0, 0.6]]]);

  return (
    <>
      <GeoJSONSource id="gipfel" data={data}>
        <Layer id="gipfel-punkt" type="circle" paint={{ 'circle-radius': 4, 'circle-color': PEAK_BROWN, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.5 }} />
        {names && <Layer id="gipfel-name" {...names} />}
      </GeoJSONSource>
      {reached.map((p) => (
        <Marker key={p.id} id={`g${p.id}`} lngLat={[p.lon, p.lat]} onPress={onPress && (() => onPress(p))}>
          <PeakPin />
        </Marker>
      ))}
    </>
  );
}

/** Gipfel überall gleich: erreicht = Berg auf braunem Kreis, fehlt noch (`open`) = weiß mit orangem Rand */
export function PeakPin({ size = 28, open }: { size?: number; open?: boolean }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: open ? '#fff' : PEAK_BROWN, borderWidth: 2, borderColor: open ? '#D9480F' : '#fff', alignItems: 'center', justifyContent: 'center' }}>
      <Mountain size={Math.round(size / 2)} color={open ? '#D9480F' : '#fff'} />
    </View>
  );
}
