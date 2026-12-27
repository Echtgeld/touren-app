import { haversine } from './geo';
import { brouterRoute, type LngLat, type MoveKind, type RoutePoint, type RouteResult } from './routing';

/** Rückweg einer Rundtour: Führt er über den Hinweg, und gibt es einen anderen ohne großen Umweg? */

/** So nah (m) am Hinweg gilt der Rückweg als derselbe Weg */
const NEAR = 25;
/** Ein anderer Rückweg darf höchstens so viel länger sein und höchstens zu diesem Anteil auf dem Hinweg liegen */
const MAX_DETOUR = 1.4;
const MAX_SHARED = 0.6;

/** Punkte im Abstand von höchstens step Metern */
function dense(line: (RoutePoint | LngLat)[], step: number): LngLat[] {
  const out: LngLat[] = [];
  for (let i = 1; i < line.length; i++) {
    const [a, b] = [line[i - 1], line[i]];
    const n = Math.max(1, Math.ceil(haversine(a[1], a[0], b[1], b[0]) / step));
    for (let k = 0; k < n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  }
  const last = line[line.length - 1];
  if (last) out.push([last[0], last[1]]);
  return out;
}

/** Abstand (m) jedes Punkts zum Hinweg, höchstens max. Ein Raster hält das auch bei langen Touren schnell. */
function distances(points: LngLat[], out: RoutePoint[], max = 1000): number[] {
  if (!out.length) return points.map(() => max);
  const kx = 111_320 * Math.cos((out[0][1] * Math.PI) / 180);
  const ky = 110_574;
  const cell = 100;
  const grid = new Map<string, [number, number][]>();
  for (const p of dense(out, 15)) {
    const x = p[0] * kx, y = p[1] * ky;
    const key = `${Math.floor(x / cell)},${Math.floor(y / cell)}`;
    const list = grid.get(key);
    if (list) list.push([x, y]);
    else grid.set(key, [[x, y]]);
  }
  return points.map((p) => {
    const x = p[0] * kx, y = p[1] * ky;
    const cx = Math.floor(x / cell), cy = Math.floor(y / cell);
    let best = max;
    // Ring für Ring nach außen, bis nichts Näheres mehr kommen kann
    for (let r = 0; r * cell <= max && (r - 1) * cell < best; r++)
      for (let i = -r; i <= r; i++)
        for (let j = -r; j <= r; j++) {
          if (Math.max(Math.abs(i), Math.abs(j)) !== r) continue;
          for (const q of grid.get(`${cx + i},${cy + j}`) ?? []) best = Math.min(best, Math.hypot(q[0] - x, q[1] - y));
        }
    return best;
  });
}

/** Anteil des Rückwegs (0 bis 1), der auf dem Hinweg liegt */
export function sharedPart(back: RoutePoint[], out: RoutePoint[]): number {
  const d = distances(dense(back, 15), out, 100);
  return d.length ? d.filter((x) => x < NEAR).length / d.length : 0;
}

/**
 * Anderer Rückweg von `from` zum Start. Die Tour merkt sich nur Punkte, deshalb kommt er als Zwischenpunkt `via` zurück,
 * über den die normale Suche diesen Weg findet. null = keiner ohne großen Umweg.
 */
export async function otherWayBack(
  from: LngLat, start: LngLat, out: RoutePoint[], direct: number, profile: string, kind: MoveKind, signal: AbortSignal,
): Promise<{ via: LngLat; extra: number } | null> {
  const good = (r: RouteResult) => r.distance <= direct * MAX_DETOUR && sharedPart(r.line, out) <= MAX_SHARED;
  const found = await Promise.all([1, 2].map((n) => brouterRoute([from, start], profile, kind, signal, n).catch(() => null)));
  if (signal.aborted) return null;
  const options = found.filter((r): r is RouteResult => !!r && good(r)).sort((a, b) => sharedPart(a.line, out) - sharedPart(b.line, out));
  for (const r of options) {
    const line = dense(r.line, 15);
    const d = distances(line, out);
    const via = line[d.indexOf(Math.max(...d))];
    const real = await brouterRoute([from, via, start], profile, kind, signal).catch(() => null);
    if (signal.aborted) return null;
    if (real && good(real)) return { via, extra: real.distance - direct };
  }
  return null;
}
