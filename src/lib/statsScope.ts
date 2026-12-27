import { getSport, listCollections, toursInCollections } from './db';

/** Auswahl der Statistik: Sportarten und Sammlungen (leer = alle) und Zeitraum. Gilt auch für die Seiten dahinter. */
export type StatsScope = { sports: string[]; collections: number[]; from: number; to: number; /** Name des Zeitraums, leer = alle Touren */ title: string };
type Params = { sport?: string; sammlung?: string; from?: string; to?: string; title?: string };

export const scopeParams = (s: StatsScope) => ({ sport: s.sports.join(','), sammlung: s.collections.join(','), from: String(s.from), to: String(s.to), title: s.title });

export function parseScope(p: Params): StatsScope {
  return { sports: p.sport ? p.sport.split(',') : [], collections: p.sammlung ? p.sammlung.split(',').map(Number) : [], from: Number(p.from) || 0, to: Number(p.to) || 8.64e15, title: p.title ?? '' };
}

/** Prüft Sportart und Sammlungen, nicht den Zeitraum */
export function scopeFilter({ sports, collections }: Pick<StatsScope, 'sports' | 'collections'>) {
  const ids = collections.length ? toursInCollections(collections) : null;
  return (sport: string, tourId: number) => (sports.length === 0 || sports.includes(sport)) && (!ids || ids.has(tourId));
}

export const inRange = (t: number, r: { from: number; to: number }) => t >= r.from && t < r.to;

/** „September 2026 · Wandern · Allgäu“, leer ohne Einschränkung */
export function scopeText(s: StatsScope) {
  const sports = s.sports.length > 2 ? `${s.sports.length} Sportarten` : s.sports.map((id) => getSport(id)?.name).filter(Boolean).join(', ');
  const cols = s.collections.length > 2 ? `${s.collections.length} Sammlungen` : listCollections().filter((x) => s.collections.includes(x.id)).map((x) => x.name).join(', ');
  return [s.title, sports, cols].filter(Boolean).join(' · ');
}
