import type { Tour } from './db';
import { haversine } from './geo';

/** Von–bis, null = keine Grenze nach oben */
export type Span = { min: number; max: number | null };
/** „Dieser Monat“, „Dieses Jahr“ und „Letzte 12 Monate“ gelten immer für heute, sonst einzelne Tage (Beginn des ersten und des letzten Tages) */
export type DateFilter = { kind: 'monat' } | { kind: 'jahr' } | { kind: 'zwoelf' } | { kind: 'tage'; from: number; to: number };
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
  /** Umkreis, es zählt der Startpunkt der Tour */
  place: PlaceFilter | null;
};
export const NO_FILTER: TourFilter = { date: null, time: null, distance: null, ascent: null, place: null };

export const TIME_STOPS = [0, 0.25, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 7, 8, 10, 12, 24];
export const DISTANCE_STOPS = [0, 1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 80, 100, 150, 200];
export const ASCENT_STOPS = [0, 50, 100, 200, 300, 400, 500, 600, 800, 1000, 1200, 1500, 2000, 2500, 3000, 4000];
export const RADIUS_STOPS = [100, 200, 300, 400, 500, 750, 1000, 1500, 2000, 3000, 4000, 5000, 7500, 10000];

/** Zeitraum in ms, `to` gehört nicht mehr dazu */
export function dateRange(d: DateFilter, now = new Date()): { from: number; to: number } {
  if (d.kind === 'monat') return { from: +new Date(now.getFullYear(), now.getMonth(), 1), to: +new Date(now.getFullYear(), now.getMonth() + 1, 1) };
  if (d.kind === 'jahr') return { from: +new Date(now.getFullYear(), 0, 1), to: +new Date(now.getFullYear() + 1, 0, 1) };
  if (d.kind === 'zwoelf') return { from: +new Date(now.getFullYear() - 1, now.getMonth(), now.getDate() + 1), to: +new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1) };
  const end = new Date(d.to);
  return { from: d.from, to: +new Date(end.getFullYear(), end.getMonth(), end.getDate() + 1) };
}

/** Was der Filter von einer Tour oder Planung braucht */
export type Filterable = Pick<Tour, 'started_at' | 'moving_time' | 'distance' | 'ascent' | 'line'>;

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
    if (!within(t.moving_time / 3600, f.time) || !within(t.distance / 1000, f.distance) || !within(t.ascent, f.ascent)) return false;
    if (!p) return true;
    const s = startOf(t);
    return !!s && haversine(p.lat, p.lon, s[1], s[0]) <= p.radius;
  };
}

const de = (n: number) => n.toLocaleString('de-DE', { maximumFractionDigits: 2 });
const spanText = (s: Span, unit: string) =>
  s.max == null ? `ab ${de(s.min)} ${unit}` : s.min > 0 ? `${de(s.min)}–${de(s.max)} ${unit}` : `bis ${de(s.max)} ${unit}`;
export const radiusText = (m: number) => (m < 1000 ? `${m} m` : `${de(m / 1000)} km`);
const day = (ms: number, year = true) => new Date(ms).toLocaleDateString('de-DE', { day: 'numeric', month: 'numeric', ...(year && { year: '2-digit' }) });

const first = (t: string) => t[0].toUpperCase() + t.slice(1);

/** Beschriftung der eingeschalteten Filter, null = nicht gefiltert */
export function filterLabels(f: TourFilter): Record<keyof TourFilter, string | null> {
  const d = f.date;
  return {
    date: !d ? null
      : d.kind === 'monat' ? 'Dieser Monat'
      : d.kind === 'jahr' ? 'Dieses Jahr'
      : d.kind === 'zwoelf' ? 'Letzte 12 Monate'
      : d.from === d.to ? day(d.from)
      : `${day(d.from, new Date(d.from).getFullYear() !== new Date(d.to).getFullYear())}–${day(d.to)}`,
    time: f.time && first(spanText(f.time, 'h')),
    distance: f.distance && first(spanText(f.distance, 'km')),
    ascent: f.ascent && first(spanText(f.ascent, 'hm')),
    place: f.place && `${f.place.name} · ${radiusText(f.place.radius)}`,
  };
}
