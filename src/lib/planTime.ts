import { getPoints, getSport, getTourPace, listTours, setTourPace, speedKindOf, type Tour } from './db';
import { getDefault } from './defaults';
import { buildProfile } from './geo';
import { addSums, averageRates, emptySums, type PaceRates, type PaceSums, personalTime, ratesFrom, totalDistance, tourSums } from './pace';
import { bikeSpeed, brouterProfile, type RoutePoint } from './routing';

/** So viele der neuesten Touren je Sportart zählen, damit die Werte zur aktuellen Form passen */
const RECENT = 30;
// Bei Änderungen an tourSums hochzählen, dann werden die Touren neu ausgewertet
const PACE_VERSION = 1;

export type OwnPace = { rates: PaceRates | null; sums: PaceSums; tours: number };

/** Ausgewertete Tour aus dem Zwischenspeicher, neu berechnet nach Zuschneiden, neuen Höhen oder anderer Sportart */
function sumsOf(t: Tour): PaceSums {
  const kind = speedKindOf(t.sport);
  const stamp = [PACE_VERSION, kind, t.distance, t.moving_time, t.ascent, t.descent].join('|');
  const known = getTourPace(t.id);
  if (known?.stamp === stamp) return JSON.parse(known.data) as PaceSums;
  const sums = tourSums(buildProfile(getPoints(t.id), kind), kind);
  setTourPace(t.id, stamp, JSON.stringify(sums));
  return sums;
}

/** Eigenes Tempo in einer Sportart */
export function ownPace(sportId: string, all: Tour[] = listTours()): OwnPace {
  const sums = emptySums();
  const tours = all.filter((t) => t.sport === sportId).slice(0, RECENT);
  for (const t of tours) addSums(sums, sumsOf(t));
  const sp = getSport(sportId);
  const { kind, profile } = brouterProfile(sp?.icon, sp?.name);
  return { rates: ratesFrom(sums, averageRates(kind, kind === 'rad' ? bikeSpeed(profile) : 4)), sums, tours: tours.length };
}

/** Tempo (m/s) für die Anzeige, null = dafür noch zu wenig aufgezeichnet */
export function shownSpeeds({ sums }: OwnPace) {
  const v = (s: { d: number; t: number }) => (s.d >= 1000 && s.t > 0 ? s.d / s.t : null);
  return { flat: v(sums.flat), up: v(sums.up), down: v(sums.down), distance: totalDistance(sums) };
}

/** Einstellung „Zeit beim Planen“ */
export const TIME_MODES = [
  { id: 'durchschnitt', label: 'Durchschnitt' },
  { id: 'persoenlich', label: 'Persönlich' },
  { id: 'beide', label: 'Beides' },
] as const;
export type TimeMode = (typeof TIME_MODES)[number]['id'];
export const timeMode = () => getDefault('planTime') as TimeMode;

/** own = persönliche Zeit (null = zu wenig Touren), main = die Zeit, die gilt, wenn nur eine Platz hat */
export type PlanTime = { mode: TimeMode; average: number; own: number | null; main: number };

export function planTime(line: RoutePoint[], sportId: string, average: number, pace?: OwnPace): PlanTime {
  const mode = timeMode();
  const rates = mode === 'durchschnitt' ? null : (pace ?? ownPace(sportId)).rates;
  const own = rates && line.length > 1 ? personalTime(line, rates) : null;
  return { mode, average, own, main: own ?? average };
}

/** Nach dem Start alle Touren einmal auswerten, damit das Planen danach sofort rechnet */
export function warmUpPace() {
  const tours = listTours();
  for (const id of new Set(tours.map((t) => t.sport))) ownPace(id, tours);
}
