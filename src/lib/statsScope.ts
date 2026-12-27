import { getSport, listCollections, toursInCollection } from './db';

/** Auswahl der Statistik: Sportarten (leer = alle), Sammlung ('' = alle) und Zeitraum. Gilt auch für die Seiten dahinter. */
export type StatsScope = { sports: string[]; collection: string; from: number; to: number; /** Name des Zeitraums, leer = alle Touren */ title: string };
type Params = { sport?: string; sammlung?: string; from?: string; to?: string; title?: string };

export const scopeParams = (s: StatsScope) => ({ sport: s.sports.join(','), sammlung: s.collection, from: String(s.from), to: String(s.to), title: s.title });

export function parseScope(p: Params): StatsScope {
  return { sports: p.sport ? p.sport.split(',') : [], collection: p.sammlung ?? '', from: Number(p.from) || 0, to: Number(p.to) || 8.64e15, title: p.title ?? '' };
}

/** Prüft Sportart und Sammlung, nicht den Zeitraum */
export function scopeFilter({ sports, collection }: Pick<StatsScope, 'sports' | 'collection'>) {
  const ids = collection ? toursInCollection(Number(collection)) : null;
  return (sport: string, tourId: number) => (sports.length === 0 || sports.includes(sport)) && (!ids || ids.has(tourId));
}

export const inRange = (t: number, r: { from: number; to: number }) => t >= r.from && t < r.to;

/** „September 2026 · Wandern · Allgäu“, leer ohne Einschränkung */
export function scopeText(s: StatsScope) {
  const sports = s.sports.length > 2 ? `${s.sports.length} Sportarten` : s.sports.map((id) => getSport(id)?.name).filter(Boolean).join(', ');
  const collection = s.collection && listCollections().find((x) => String(x.id) === s.collection)?.name;
  return [s.title, sports, collection].filter(Boolean).join(' · ');
}
