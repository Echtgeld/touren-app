import { haversine } from './geo';
import { peakDist } from './peakMap';
import { type Peak, peaksInBounds } from './peaks';
import { peaksOnLine } from './planPeaks';
import { brouterRoute, knowRoute, type LngLat, type MoveKind, type RoutePoint, type RouteResult } from './routing';

/**
 * Rundtouren vorschlagen: vom Start in mehrere Richtungen je eine Runde in der gewünschten Länge.
 * Die Zwischenpunkte liegen auf einem Kreis oder, mit „Viele Gipfel“, auf Gipfeln in Reichweite.
 * Den Weg dazwischen sucht wie beim Planen BRouter.
 */

export type RoundTrip = { points: LngLat[]; route: RouteResult; peaks: number };

/** So viel länger als die Luftlinie sind Wege im Mittel, wird je Richtung nach der ersten Antwort angepasst */
const DETOUR = 1.35;
const DIRECTIONS = 6;
/** Höchstens so viele Anfragen gleichzeitig, BRouter ist ein kostenloser Dienst */
const PARALLEL = 3;
const MAX_PEAKS = 8;

const move = (p: LngLat, angle: number, m: number): LngLat => [
  p[0] + (Math.sin(angle) * m) / (111_320 * Math.cos((p[1] * Math.PI) / 180)),
  p[1] + (Math.cos(angle) * m) / 110_574,
];
type Pt = LngLat | RoutePoint;
const dist = (a: Pt, b: Pt) => haversine(a[1], a[0], b[1], b[0]);
const lineLength = (pts: LngLat[]) => pts.slice(1).reduce((s, p, i) => s + dist(pts[i], p), 0);

/** Drei Punkte auf einem Kreis, der durch den Start geht und in Richtung `angle` liegt */
function circle(start: LngLat, angle: number, around: number): LngLat[] {
  const r = around / (2 * Math.PI);
  const mid = move(start, angle, r);
  return [-90, 0, 90].map((a) => move(mid, angle + (a * Math.PI) / 180, r));
}

/** Anteil des Wegs (0 bis 1), der ein zweites Mal gegangen wird */
export function repeatedPart(line: RoutePoint[]): number {
  const step = 20;
  const pts: LngLat[] = [];
  for (let i = 1; i < line.length; i++) {
    const n = Math.max(1, Math.round(dist(line[i - 1], line[i]) / step));
    for (let k = 0; k < n; k++) pts.push([line[i - 1][0] + ((line[i][0] - line[i - 1][0]) * k) / n, line[i - 1][1] + ((line[i][1] - line[i - 1][1]) * k) / n]);
  }
  if (pts.length < 20) return 0;
  const kx = 111_320 * Math.cos((pts[0][1] * Math.PI) / 180);
  const cell = 20;
  const at = pts.map((p) => [Math.floor((p[0] * kx) / cell), Math.floor((p[1] * 110_574) / cell)]);
  const grid = new Map<string, number[]>();
  at.forEach(([x, y], i) => {
    const key = `${x},${y}`;
    const list = grid.get(key);
    if (list) list.push(i);
    else grid.set(key, [i]);
  });
  let twice = 0;
  at.forEach(([x, y], i) => {
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (grid.get(`${x + dx},${y + dy}`)?.some((j) => i - j > 10)) return void twice++;
  });
  return twice / pts.length;
}

/** Stelle der Linie, die p am nächsten liegt, gesucht ab `from` */
function nearestIndex(line: RoutePoint[], p: LngLat, from: number) {
  let best = from;
  for (let i = from; i < line.length; i++) if (dist(line[i], p) < dist(line[best], p)) best = i;
  return best;
}

/**
 * Zwischenpunkte auf den Weg setzen und Stichwege kappen: Geht es zu einem Punkt hin und auf demselben Weg zurück,
 * wandert er an die Stelle, an der sich Hin- und Rückweg trennen.
 */
function withoutSpurs(vias: LngLat[], line: RoutePoint[]): { vias: LngLat[]; cut: boolean } {
  let from = 0;
  let cut = false;
  const moved = vias.map((v) => {
    const i = nearestIndex(line, v, from);
    from = i;
    let k = 0;
    while (i - k > 0 && i + k < line.length - 1 && dist(line[i - k - 1], line[i + k + 1]) < 15) k++;
    const p = line[Math.max(0, i - k)];
    if (dist(p, line[i]) > 15) cut = true;
    return [p[0], p[1]] as LngLat;
  });
  return { vias: moved, cut };
}

/** Reihenfolge der Runde: nacheinander dort einfügen, wo der Umweg am kleinsten ist */
function insert(list: LngLat[], p: LngLat): LngLat[] {
  let best = 1;
  let cost = Infinity;
  for (let i = 1; i < list.length; i++) {
    const d = dist(list[i - 1], p) + dist(p, list[i]) - dist(list[i - 1], list[i]);
    if (d < cost) [cost, best] = [d, i];
  }
  return [...list.slice(0, best), p, ...list.slice(best)];
}

/** Gipfel in Richtung `angle`, so viele wie in die Länge passen. Zuerst der, der die Runde am wenigsten verlängert. */
function peakLoop(start: LngLat, angle: number, straight: number, all: Peak[]): LngLat[] {
  const dir = (p: Peak) => Math.atan2((p.lon - start[0]) * Math.cos((start[1] * Math.PI) / 180), p.lat - start[1]);
  const off = (p: Peak) => Math.abs(Math.atan2(Math.sin(dir(p) - angle), Math.cos(dir(p) - angle)));
  let left = all.filter((p) => off(p) < Math.PI / 3);
  // Mit einem Gipfel in dieser Richtung anfangen, der weder zu nah noch zu weit weg ist
  const first = [...left].sort((a, b) => Math.abs(peakDist(start, a) - straight * 0.33) + off(a) * straight * 0.1 - Math.abs(peakDist(start, b) - straight * 0.33) - off(b) * straight * 0.1)[0];
  if (!first) return [];
  let loop: LngLat[] = [start, [first.lon, first.lat], start];
  left = left.filter((p) => p !== first);
  while (loop.length - 2 < MAX_PEAKS) {
    const next = left
      .map((p) => insert(loop, [p.lon, p.lat]))
      .map((l) => ({ l, len: lineLength(l) }))
      .sort((a, b) => a.len - b.len)[0];
    if (!next || next.len > straight) break;
    loop = next.l;
    left = left.filter((p) => !loop.some((q) => q[0] === p.lon && q[1] === p.lat));
  }
  return loop.slice(1, -1);
}

/** Aufgaben mit höchstens PARALLEL gleichzeitig abarbeiten */
async function inTurns<T, R>(list: T[], job: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = [];
  let next = 0;
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    while (next < list.length) {
      const i = next++;
      out[i] = await job(list[i]);
    }
  }));
  return out;
}

/** Wie gut passt der Vorschlag? Kleiner ist besser */
function penalty(x: RoundTrip & { again: number }, wanted: number, peaks: boolean) {
  const off = Math.abs(x.route.distance - wanted) / wanted;
  return off * 2 + x.again * (peaks ? 0.8 : 1.5) - (peaks ? Math.min(x.peaks, MAX_PEAKS) * 0.15 : 0);
}

/** Fast gleiche Runden (gleich lang und dieselben Gipfel) nur einmal zeigen */
export const sameTrip = (x: RoundTrip, y: RoundTrip) => Math.abs(x.route.distance - y.route.distance) < 30 && x.peaks === y.peaks;

/** Bis zu vier Runden, die beste zuerst. `onProgress` meldet, wie weit die Suche ist, und schon fertige gute Runden. Leer = nichts gefunden, `failed` = der Routendienst war nicht erreichbar. */
export async function suggestRoundTrips(start: LngLat, wanted: number, manyPeaks: boolean, profile: string, kind: MoveKind, signal: AbortSignal, onProgress?: (part: number, trip?: RoundTrip) => void): Promise<{ trips: RoundTrip[]; failed: boolean }> {
  let answers = 0;
  let done = 0;
  let fine = 0;
  const reach = wanted / 2 / 1.1;
  const [w, s] = move(start, (5 * Math.PI) / 4, reach * Math.SQRT2);
  const [e, n] = move(start, Math.PI / 4, reach * Math.SQRT2);
  const near = manyPeaks ? peaksInBounds([w, s, e, n], Infinity).filter((p) => peakDist(start, p) < reach && peakDist(start, p) > 100) : [];

  const found = await inTurns(Array.from({ length: DIRECTIONS }, (_, i) => (i * 2 * Math.PI) / DIRECTIONS), async (angle) => {
    let best: (RoundTrip & { again: number }) | null = null;
    let detour = DETOUR;
    // Vier gute Runden reichen, bei den Gipfeln lohnt der Blick in alle Richtungen
    if (fine >= 4 && !manyPeaks) return null;
    for (let round = 0; round < 3 && !signal.aborted; round++) {
      const straight = wanted / detour;
      const tops = manyPeaks ? peakLoop(start, angle, straight, near) : [];
      const vias = tops.length ? tops : circle(start, angle, straight);
      let points = [start, ...vias, start];
      let route: RouteResult;
      try {
        route = await brouterRoute(points, profile, kind, signal);
        answers++;
        if (!tops.length) {
          const x = withoutSpurs(vias, route.line);
          points = [start, ...x.vias, start];
          if (x.cut) route = await brouterRoute(points, profile, kind, signal);
          else knowRoute(points, route, profile, kind);
        }
      } catch {
        break; // Punkt nicht erreichbar (z. B. im See) oder kein Netz
      }
      const x = { points, route, peaks: peaksOnLine(route.line).length, again: repeatedPart(route.line) };
      if (!best || penalty(x, wanted, manyPeaks) < penalty(best, wanted, manyPeaks)) best = x;
      const ratio = route.distance / wanted;
      if (ratio > 0.9 && ratio < 1.1) break;
      detour = Math.min(4, Math.max(1, detour * ratio));
    }
    const b = best as (RoundTrip & { again: number }) | null;
    const ok = !!b && Math.abs(b.route.distance - wanted) / wanted < 0.12 && b.again < 0.15;
    if (ok) fine++;
    // Gute Runden gleich zeigen. Bei „Viele Gipfel“ kommt es auf den Vergleich an, deshalb dort erst am Ende
    onProgress?.(++done / DIRECTIONS, ok && !manyPeaks ? b : undefined);
    return b;
  });

  const good = found
    .filter((x): x is NonNullable<typeof x> => !!x && Math.abs(x.route.distance - wanted) / wanted < 0.35 && x.again < (manyPeaks ? 0.5 : 0.35))
    .sort((a, b) => penalty(a, wanted, manyPeaks) - penalty(b, wanted, manyPeaks));
  const trips = good.filter((x, i) => !good.slice(0, i).some((y) => sameTrip(x, y)));
  return { trips: trips.slice(0, 4), failed: answers === 0 };
}
