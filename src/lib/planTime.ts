import { getPoints, getSport, getTourPace, listTours, type Plan, setTourPace, speedKindOf, type Tour } from './db';
import { getDefault } from './defaults';
import { buildProfile } from './geo';
import { addSums, averageRates, emptySums, type PaceRates, type PaceSums, personalTime, ratesFrom, tourSums } from './pace';
import { averageTime, bikeSpeed, brouterProfile, type RoutePoint, RUN_KMH, speedKind, WALK_KMH } from './routing';

/** So viele der neuesten Touren je Sportart zählen, damit die Werte zur aktuellen Form passen */
const RECENT = 30;
/** Meter, ab denen ein Tempo in den Einstellungen angezeigt wird */
const MIN_SHOWN = 1000;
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
  return { rates: ratesFrom(sums, averageRates(speedKind(kind), kind === 'rad' ? bikeSpeed(profile) : kind === 'lauf' ? RUN_KMH : WALK_KMH)), sums, tours: tours.length };
}

export type Speeds = { flat: number | null; up: number | null; down: number | null };

/** Tempo (m/s) für die Anzeige, null = dafür noch zu wenig aufgezeichnet */
export function ownSpeeds({ sums, rates }: OwnPace): Speeds {
  const v = (s: { d: number; t: number }) => (rates && s.d >= MIN_SHOWN && s.t > 0 ? s.d / s.t : null);
  return { flat: v(sums.flat), up: v(sums.up), down: v(sums.down) };
}

/**
 * Tempo (m/s), mit dem die Durchschnittszeit rechnet. Bergauf und bergab hängt es von der Steigung ab. Genommen wird
 * die mittlere Steigung der eigenen Touren, damit es mit dem eigenen Tempo vergleichbar ist, sonst 10 %.
 */
export function averageSpeeds(sportId: string, { sums }: OwnPace): Speeds {
  const sp = getSport(sportId);
  const { kind, profile } = brouterProfile(sp?.icon, sp?.name);
  const time = (d: number, up: number, down: number) => averageTime(kind, d, up, down, profile);
  const climb = (s: { d: number; h: number }) => 1000 * (s.d >= MIN_SHOWN ? s.h / s.d : 0.1);
  return { flat: 1000 / time(1000, 0, 0), up: 1000 / time(1000, climb(sums.up), 0), down: 1000 / time(1000, 0, climb(sums.down)) };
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

/** Durchschnittszeit einer gespeicherten Planung, immer mit den heutigen Durchschnittswerten */
export function planAverage(p: Pick<Plan, 'sport' | 'distance' | 'ascent' | 'descent'>) {
  const sp = getSport(p.sport);
  const { kind, profile } = brouterProfile(sp?.icon, sp?.name);
  return averageTime(kind, p.distance, p.ascent, p.descent, profile);
}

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
