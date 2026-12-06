import type { PeakVisitRow } from './db';

export type PeakSummary = {
  id: number;
  name: string;
  ele: number | null;
  count: number;
  /** letzte Tour, auf der der Gipfel erreicht wurde */
  lastTour: number;
  lastAt: number;
};

/** Besuche zu Gipfeln zusammenfassen, sortiert nach Höhe (höchster zuerst) */
export function summarizePeaks(visits: PeakVisitRow[]): { list: PeakSummary[]; visits: number } {
  const m = new Map<number, PeakSummary>();
  for (const v of visits) {
    const e = m.get(v.id);
    if (e) {
      e.count++;
      if (v.t > e.lastAt) {
        e.lastAt = v.t;
        e.lastTour = v.tour_id;
      }
    } else {
      m.set(v.id, { id: v.id, name: v.name, ele: v.ele, count: 1, lastTour: v.tour_id, lastAt: v.t });
    }
  }
  const list = [...m.values()].sort((a, b) => (b.ele ?? -1) - (a.ele ?? -1) || a.name.localeCompare(b.name, 'de'));
  return { list, visits: visits.length };
}
