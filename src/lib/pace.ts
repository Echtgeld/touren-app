import { haversine, type ProfilePoint, type SpeedKind } from './geo';
import { type RoutePoint, WALK_KMH } from './routing';

/**
 * Persönliche Zeit beim Planen: aus den eigenen Touren das Tempo in der Ebene, bergauf und bergab ermitteln
 * und damit die Zeit einer geplanten Strecke berechnen.
 *
 * Touren und geplante Strecken werden gleich zerlegt: in Stücke von etwa 200 m, eingeteilt nach ihrer Steigung.
 * Abstimmung und Messwerte: docs/besonderheiten.md, Abschnitt „Persönliche Zeit beim Planen“.
 */
const PIECE = 200; // m
const FLAT = 0.04; // bis 4 % Steigung = eben
const MIN_TOTAL = 5000; // m, vorher gibt es keine persönliche Zeit
const MIN_FLAT = 2000; // m in der Ebene
const MIN_CLIMB = 100; // Höhenmeter bergauf bzw. bergab

/** Strecke (m), Bewegungszeit (s) und Höhenunterschied (m) */
type Sum = { d: number; t: number; h: number };
export type PaceSums = { flat: Sum; up: Sum; down: Sum };
/** flat: Sekunden je Meter; up/down: zusätzliche Sekunden je Höhenmeter (bergab auf dem Rad meist negativ) */
export type PaceRates = { flat: number; up: number; down: number };

export const emptySums = (): PaceSums => ({ flat: { d: 0, t: 0, h: 0 }, up: { d: 0, t: 0, h: 0 }, down: { d: 0, t: 0, h: 0 } });

/** Dieselben Größen für die Durchschnittszeit (DIN 33466 bzw. bikeTime), als Ersatz, wo eigene Werte fehlen */
export function averageRates(kind: SpeedKind, kmh: number): PaceRates {
  // Beim Laufen auch bergauf und bergab entsprechend schneller (siehe averageTime)
  const foot = WALK_KMH / kmh;
  const flat = 3.6 / kmh;
  return kind === 'rad' ? { flat, up: 6, down: 0 } : { flat, up: 9 * foot, down: 4.2 * foot };
}

/** Unmögliche Stücke weglassen, z. B. Seilbahn, Lift oder Autofahrt */
function plausible(d: number, t: number, h: number, kind: SpeedKind) {
  if (t <= 0 || Math.abs(h) > d * 0.6) return false;
  return kind === 'rad' ? d / t < 25 && h / t < 1 : d / t < 6 && h / t < 0.6;
}

/** Eine aufgezeichnete Tour zerlegen */
export function tourSums(profile: ProfilePoint[], kind: SpeedKind): PaceSums {
  const sums = emptySums();
  let from = 0;
  for (let i = 1; i < profile.length; i++) {
    const a = profile[from];
    const b = profile[i];
    const d = b.d - a.d;
    if (d < PIECE) continue;
    from = i;
    if (a.ele == null || b.ele == null) continue;
    const t = b.mt - a.mt;
    const h = b.ele - a.ele;
    if (!plausible(d, t, h, kind)) continue;
    const s = Math.abs(h) < FLAT * d ? sums.flat : h > 0 ? sums.up : sums.down;
    s.d += d;
    s.t += t;
    s.h += Math.abs(h);
  }
  return sums;
}

export function addSums(a: PaceSums, b: PaceSums) {
  for (const k of ['flat', 'up', 'down'] as const) {
    a[k].d += b[k].d;
    a[k].t += b[k].t;
    a[k].h += b[k].h;
  }
}

export const totalDistance = (s: PaceSums) => s.flat.d + s.up.d + s.down.d;

/** Eigene Werte aus allen Touren einer Sportart, null = noch zu wenig aufgezeichnet */
export function ratesFrom(s: PaceSums, average: PaceRates): PaceRates | null {
  if (totalDistance(s) < MIN_TOTAL) return null;
  // Wo eigene Werte fehlen, gilt der Durchschnitt, so viel schneller oder langsamer wie man insgesamt ist
  const usual = totalDistance(s) * average.flat + s.up.h * average.up + s.down.h * average.down;
  const ratio = (s.flat.t + s.up.t + s.down.t) / usual;
  const flat = s.flat.d >= MIN_FLAT ? s.flat.t / s.flat.d : average.flat * ratio;
  const extra = (x: Sum, fallback: number) => (x.h >= MIN_CLIMB ? (x.t - x.d * flat) / x.h : fallback * ratio);
  return { flat, up: Math.max(0, extra(s.up, average.up)), down: extra(s.down, average.down) };
}

/** Zeit in Sekunden für eine geplante Strecke. Ohne Höhen (gerade Linien) zählt das Tempo in der Ebene. */
export function personalTime(line: RoutePoint[], r: PaceRates): number {
  let time = 0;
  let d = 0;
  let from = 0;
  for (let i = 1; i < line.length; i++) {
    d += haversine(line[i - 1][1], line[i - 1][0], line[i][1], line[i][0]);
    if (d < PIECE && i < line.length - 1) continue;
    const a = line[from][2];
    const b = line[i][2];
    // Ein kurzes Reststück am Ende sagt über die Steigung nichts aus
    const h = a != null && b != null && d >= PIECE / 2 ? b - a : 0;
    const extra = Math.abs(h) < FLAT * d ? 0 : h > 0 ? h * r.up : -h * r.down;
    // Bergab wird es nicht beliebig schnell
    time += Math.max(d * r.flat * 0.4, d * r.flat + extra);
    from = i;
    d = 0;
  }
  return time;
}
