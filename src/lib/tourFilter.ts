import type { Tour } from './db';
import { haversine } from './geo';

/** Von–bis, null = keine Grenze nach oben */
export type Span = { min: number; max: number | null };
/** Monat oder Jahr ab `at` (Beginn), „Letzte 12 Monate“ gilt immer für heute, sonst einzelne Tage (Beginn des ersten und des letzten Tages) */
export type DateFilter = { kind: 'monat'; at: number } | { kind: 'jahr'; at: number } | { kind: 'zwoelf' } | { kind: 'tage'; from: number; to: number };
export type PlaceFilter = { name: string; lon: number; lat: number; /** m */ radius: number };

/** Filter der Tourenliste neben Suche, Sportart und Sammlung. null = nicht gefiltert */
export type TourFilter = {
  date: DateFilter | null;
  /** Bewegungszeit in Stunden */
  time: Span | null;
  /** km */
  distance: Span | null;
  /** Höhenmeter bergauf */
  ascent: Span | null;
  /** Höhenmeter bergab */
  descent: Span | null;
  /** Anzahl Gipfel */
  peaks: Span | null;
  /** Umkreis, es zählt der Startpunkt der Tour */
  place: PlaceFilter | null;
};
export const NO_FILTER: TourFilter = { date: null, time: null, distance: null, ascent: null, descent: null, peaks: null, place: null };

/** Beginn des Monats oder Jahres, in dem `t` liegt */
export function periodStart(kind: 'monat' | 'jahr', t: number) {
  const d = new Date(t);
  return +new Date(d.getFullYear(), kind === 'monat' ? d.getMonth() : 0, 1);
}

export const TIME_STOPS = [0, 0.25, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 10, 12, 24];
export const DISTANCE_STOPS = [0, 1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100, 150, 200];
/** Höhenmeter bergauf und bergab */
export const CLIMB_STOPS = [0, 50, 100, 200, 300, 400, 500, 600, 800, 1000, 1200, 1500, 2000, 2500, 3000, 4000];
/** Stufen, die zu den eigenen Touren passen: vom kleinsten bis zum größten Wert, `step` = Genauigkeit an den Enden */
export function stopsFor(values: number[], stops: readonly number[], step: number): readonly number[] {
  if (!values.length) return stops;
  const round = (n: number) => Number((n * step).toFixed(2));
  const lo = round(Math.floor(Math.min(...values) / step + 1e-9));
  let hi = round(Math.ceil(Math.max(...values) / step - 1e-9));
  if (hi <= lo) hi = round(lo / step + 1);
  return [lo, ...stops.filter((s) => s > lo && s < hi), hi];
}

/** Jede Anzahl Gipfel von 0 bis zur größten eigenen */
export const peakStops = (counts: number[]): readonly number[] => Array.from({ length: Math.max(1, ...counts) + 1 }, (_, i) => i);

export const RADIUS_STOPS = [100, 200, 300, 400, 500, 750, 1000, 1500, 2000, 3000, 4000, 5000, 7500, 10000];

/** Zeitraum in ms, `to` gehört nicht mehr dazu */
export function dateRange(d: DateFilter, now = new Date()): { from: number; to: number } {
  if (d.kind === 'monat' || d.kind === 'jahr') {
    const a = new Date(d.at);
    return { from: d.at, to: d.kind === 'monat' ? +new Date(a.getFullYear(), a.getMonth() + 1, 1) : +new Date(a.getFullYear() + 1, 0, 1) };
  }
  if (d.kind === 'zwoelf') return { from: +new Date(now.getFullYear() - 1, now.getMonth(), now.getDate() + 1), to: +new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) };
  const end = new Date(d.to);
  return { from: d.from, to: +new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1) };
}

/** Was der Filter von einer Tour oder Planung braucht */
export type Filterable = Pick<Tour, 'started_at' | 'moving_time' | 'distance' | 'ascent' | 'descent' | 'line'> & { /** Anzahl Gipfel */ peaks: number };

/** Startpunkt [lon, lat] aus der gespeicherten Linie, ohne sie ganz zu lesen */
export function startOf(t: Pick<Tour, 'line'>): [number, number] | null {
  const m = /^\[\[(-?[\d.]+),(-?[\d.]+)/.exec(t.line ?? '');
  return m ? [Number(m[1]), Number(m[2])] : null;
}

const within = (v: number, s: Span | null) => !s || (v >= s.min && (s.max == null || v <= s.max));

/** Prüft Touren und Planungen gegen den Filter */
export function tourMatcher(f: TourFilter): (t: Filterable) => boolean {
  const range = f.date && dateRange(f.date);
  const p = f.place;
  return (t) => {
    if (range && (t.started_at < range.from || t.started_at >= range.to)) return false;
    if (!within(t.moving_time / 3600, f.time) || !within(t.distance / 1000, f.distance) || !within(t.ascent, f.ascent) || !within(t.descent, f.descent) || !within(t.peaks, f.peaks)) return false;
    if (!p) return true;
    const s = startOf(t);
    return !!s && haversine(p.lat, p.lon, s[1], s[0]) <= p.radius;
  };
}

export const de = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 2 });
const spanText = (s: Span, unit: string) =>
  s.max == null ? `ab ${de(s.min)} ${unit}` : s.min > 0 ? `${de(s.min)}–${de(s.max)} ${unit}` : `bis ${de(s.max)} ${unit}`;
const peaksText = (s: Span) => (s.max === 0 ? 'Ohne Gipfel' : s.max == null ? `Ab ${s.min} Gipfel` : s.min === s.max ? `${s.min} Gipfel` : s.min > 0 ? `${s.min}–${s.max} Gipfel` : `Bis ${s.max} Gipfel`);
export const radiusText = (m: number) => (m < 1000 ? `${m} m` : `${de(m / 1000)} km`);
const day = (ms: number, year = true) => new Date(ms).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric', ...(year && { year: '2-digit' }) });

const first = (t: string) => t[0].toUpperCase() + t.slice(1);

/** „Dezember 2026“, „2026“ oder „Letzte 12 Monate“ */
export function periodText(d: Exclude<DateFilter, { kind: 'tage' }>) {
  if (d.kind === 'zwoelf') return 'Letzte 12 Monate';
  return new Date(d.at).toLocaleDateString('de-DE', d.kind === 'monat' ? { month: 'long', year: 'numeric' } : { year: 'numeric' });
}

/** Beschriftung der eingeschalteten Filter, null = nicht gefiltert */
export function filterLabels(f: TourFilter): Record<keyof TourFilter, string | null> {
  const d = f.date;
  return {
    date: !d ? null
      : d.kind !== 'tage' ? periodText(d)
      : d.from === d.to ? day(d.from)
      : `${day(d.from, new Date(d.from).getFullYear() !== new Date(d.to).getFullYear())}–${day(d.to)}`,
    time: f.time && first(spanText(f.time, 'h')),
    distance: f.distance && first(spanText(f.distance, 'km')),
    ascent: f.ascent && `↗ ${spanText(f.ascent, 'hm')}`,
    descent: f.descent && `↘ ${spanText(f.descent, 'hm')}`,
    peaks: f.peaks && peaksText(f.peaks),
    place: f.place && `${f.place.name} · ${radiusText(f.place.radius)}`,
  };
}
