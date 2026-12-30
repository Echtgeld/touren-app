import { useCallback, useMemo, useState } from 'react';

import { getSetting, listPeakVisits, setSetting } from './db';
import { type Peak, peaksInBounds } from './peaks';
import { summarizePeaks } from './peakStats';
import type { LngLat } from './routing';
import { parseSort, PEAK_SORTS, type Sorting, sortText } from './sort';

export const PEAK_SHOW = ['Fehlende', 'Erreichte', 'Alle'] as const;
export type PeakShow = (typeof PEAK_SHOW)[number];
export type PeakView = {
  center: LngLat;
  zoom: number;
  bounds: [number, number, number, number];
  /** Liegt der Gipfel im sichtbaren Teil? Ohne gelten nur die `bounds` */
  has?: (p: { lon: number; lat: number }) => boolean;
};

/**
 * Der Teil einer Karte, den man wirklich sieht: ohne die Streifen oben und unten, die Knöpfe und schwebendes Fenster
 * verdecken (`cover`, in Bildschirmpunkten). Stimmt auch bei gedrehter Karte. (MapLibre: 512er-Kacheln, Mercator)
 */
export function visibleView({ center, zoom, bearing = 0 }: { center: LngLat; zoom: number; bearing?: number }, size: { width: number; height: number }, cover = { top: 0, bottom: 0 }): PeakView {
  const world = 512 * 2 ** zoom;
  const merc = (lat: number) => Math.asinh(Math.tan((lat * Math.PI) / 180));
  const cy = merc(center[1]);
  const cos = Math.cos((bearing * Math.PI) / 180);
  const sin = Math.sin((bearing * Math.PI) / 180);
  // Ränder von der Kartenmitte aus, y zeigt nach unten
  const right = size.width / 2;
  const top = cover.top - size.height / 2;
  const bottom = size.height / 2 - cover.bottom;
  const corners = [[-right, top], [right, top], [right, bottom], [-right, bottom]].map(([x, y]) => {
    const east = x * cos - y * sin;
    const south = x * sin + y * cos;
    return [center[0] + (east / world) * 360, (Math.atan(Math.sinh(cy - (south / world) * 2 * Math.PI)) * 180) / Math.PI];
  });
  const lons = corners.map((q) => q[0]);
  const lats = corners.map((q) => q[1]);
  return {
    center,
    zoom,
    bounds: [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)],
    has: (p) => {
      const east = ((p.lon - center[0]) / 360) * world;
      const south = ((cy - merc(p.lat)) / (2 * Math.PI)) * world;
      const x = east * cos + south * sin;
      const y = south * cos - east * sin;
      return Math.abs(x) <= right && y >= top && y <= bottom;
    },
  };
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
    const has = v.has ?? (() => true);
    return {
      missing: peaksInBounds(v.bounds, Infinity).filter((p) => !reached.has(p.id) && has(p)),
      done: places.filter((p) => p.lon >= w && p.lon <= e && p.lat >= s && p.lat <= n && has(p)),
    };
  }, [reached, places]);
  return { reload, show, setShow, sort, setSort, reached, inView };
}
export type PeakChoice = ReturnType<typeof usePeakChoice>;
