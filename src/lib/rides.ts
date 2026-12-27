import { getPoints, getSport, getTour, RIDE } from './db';
import { buildProfile, type TrackPoint } from './geo';
import { brouterProfile, type MoveKind } from './routing';

/** Ab diesem Tempo (m/s) ist man zu Fuß bzw. auf dem Rad kaum noch aus eigener Kraft unterwegs: 25 und 45 km/h */
const FAST: Record<Exclude<MoveKind, 'auto'>, number> = { fuss: 25 / 3.6, lauf: 25 / 3.6, rad: 45 / 3.6 };
/** Steiler bergab (in %) wird ein Rad auch ohne Motor so schnell */
const DOWNHILL = -2;
/** Anteil der Strecke, der so schnell gewesen sein muss */
const SHARE = 0.4;
const MIN_DISTANCE = 1000; // m

/**
 * Passt das Tempo einer Aufzeichnung zu Bus oder Auto? Gezählt wird die Strecke mit hohem Tempo, auf dem Rad ohne
 * Abfahrten. Wer nur ein kurzes Stück mitgefahren ist, bekommt keine Frage.
 */
export function looksLikeRide(points: TrackPoint[], kind: MoveKind): boolean {
  if (kind === 'auto') return false;
  const profile = buildProfile(points, 'rad');
  const total = profile[profile.length - 1]?.d ?? 0;
  if (total < MIN_DISTANCE) return false;
  let fast = 0;
  let from = 0;
  for (let i = 1; i < profile.length; i++) {
    const p = profile[i];
    // Steigung über die letzten etwa 200 m
    while (from < i - 1 && p.d - profile[from + 1].d >= 200) from++;
    if (p.speed == null || p.speed < FAST[kind]) continue;
    const a = profile[from];
    const run = p.d - a.d;
    const grade = p.ele != null && a.ele != null && run > 50 ? ((p.ele - a.ele) / run) * 100 : 0;
    if (kind === 'rad' && grade < DOWNHILL) continue;
    fast += p.d - profile[i - 1].d;
  }
  return fast / total >= SHARE;
}

/** Dasselbe für eine gespeicherte Tour */
export function tourLooksLikeRide(id: number): boolean {
  const tour = getTour(id);
  if (!tour || tour.sport === RIDE) return false;
  const sp = getSport(tour.sport);
  return looksLikeRide(getPoints(id), brouterProfile(sp?.icon, sp?.name).kind);
}
