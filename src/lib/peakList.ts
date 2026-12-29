import { useCallback, useMemo, useState } from 'react';

import { getSetting, listPeakVisits, setSetting } from './db';
import { type Peak, peaksInBounds } from './peaks';
import { summarizePeaks } from './peakStats';
import type { LngLat } from './routing';
import { parseSort, PEAK_SORTS, type Sorting, sortText } from './sort';

export const PEAK_SHOW = ['Fehlende', 'Erreichte', 'Alle'] as const;
export type PeakShow = (typeof PEAK_SHOW)[number];
export type PeakView = { center: LngLat; zoom: number; bounds: [number, number, number, number] };

/** Ausschnitt, den eine Karte dieser Größe zeigt (MapLibre: 512er-Kacheln, Mercator) */
export function viewAround(center: LngLat, zoom: number, size: { width: number; height: number }): PeakView {
  const world = 512 * 2 ** zoom;
  const dLon = (size.width / 2 / world) * 360;
  const y = Math.asinh(Math.tan((center[1] * Math.PI) / 180));
  const dy = (size.height / 2 / world) * 2 * Math.PI;
  const lat = (v: number) => (Math.atan(Math.sinh(v)) * 180) / Math.PI;
  return { center, zoom, bounds: [center[0] - dLon, lat(y - dy), center[0] + dLon, lat(y + dy)] };
}

/** Erreichte und fehlende Gipfel samt gemerkter Auswahl und Sortierung, für die Gipfelkarte und die Gipfelliste beim Planen */
export function usePeakChoice() {
  const [visits, setVisits] = useState(listPeakVisits);
  const reload = useCallback(() => setVisits(listPeakVisits()), []);
  const [show, setShowState] = useState<PeakShow>(() => PEAK_SHOW.find((x) => x === getSetting('peakMapShow')) ?? 'Fehlende');
  const [sort, setSortState] = useState(() => parseSort(getSetting('peakMapSort'), PEAK_SORTS));
  const setShow = (v: PeakShow) => {
    setShowState(v);
    setSetting('peakMapShow', v);
  };
  const setSort = (s: Sorting) => {
    setSortState(s);
    setSetting('peakMapSort', sortText(s));
  };
  const reached = useMemo(() => new Map(summarizePeaks(visits).list.map((x) => [x.id, x])), [visits]);
  const places = useMemo(() => {
    const m = new Map<number, Peak>();
    for (const v of visits) if (!m.has(v.id)) m.set(v.id, { id: v.id, lat: v.lat, lon: v.lon, ele: v.ele, name: v.name });
    return [...m.values()];
  }, [visits]);
  /** Alles im Ausschnitt, höchste zuerst */
  const inView = useCallback((v: PeakView | null) => {
    if (!v) return { missing: [], done: [] };
    const [w, s, e, n] = v.bounds;
    return {
      missing: peaksInBounds(v.bounds, Infinity).filter((p) => !reached.has(p.id)),
      done: places.filter((p) => p.lon >= w && p.lon <= e && p.lat >= s && p.lat <= n),
    };
  }, [reached, places]);
  return { reload, show, setShow, sort, setSort, reached, inView };
}
export type PeakChoice = ReturnType<typeof usePeakChoice>;
