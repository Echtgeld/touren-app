// Linien vergleichen: Abstand eines Punkts zu einer Linie, schnell genug für viele Touren.
import { haversine } from './geo';

const R = 6371000;
const rad = Math.PI / 180;

/**
 * Linie in Mercator-Metern: [x0, y0, x1, y1, …]. So lassen sich alle Touren direkt miteinander
 * vergleichen. Echte Meter = Mercator-Meter × scale (Kosinus der Breite).
 */
export type Path = { xy: Float64Array; n: number; scale: number; /** Strecke bis zu jedem Punkt in m */ cum: Float64Array };

export function toPath(coords: readonly (readonly number[])[]): Path {
  const n = coords.length;
  const xy = new Float64Array(n * 2);
  const cum = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const [lon, lat] = coords[i];
    xy[2 * i] = R * lon * rad;
    xy[2 * i + 1] = R * Math.asinh(Math.tan(lat * rad));
    if (i) cum[i] = cum[i - 1] + haversine(coords[i - 1][1], coords[i - 1][0], lat, lon);
  }
  return { xy, n, scale: Math.cos((coords[0]?.[1] ?? 0) * rad), cum };
}

/** Quadrat des Abstands (Mercator-Meter) von (x, y) zum Linienstück i */
function dist2(p: Path, i: number, x: number, y: number) {
  const { xy } = p;
  const ax = xy[2 * i] - x;
  const ay = xy[2 * i + 1] - y;
  const dx = xy[2 * i + 2] - xy[2 * i];
  const dy = xy[2 * i + 3] - xy[2 * i + 1];
  const len = dx * dx + dy * dy;
  const f = len > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
  const ex = ax + dx * f;
  const ey = ay + dy * f;
  return ex * ex + ey * ey;
}

/**
 * Linienstück von p, das höchstens `limit` Meter von (x, y) entfernt ist, sonst -1. Gesucht wird
 * vom Stück `hint` aus nach beiden Seiten: Der nächste Punkt einer Tour liegt fast immer gleich daneben.
 */
export function near(p: Path, x: number, y: number, limit: number, hint: number) {
  const max = (limit / p.scale) ** 2;
  const last = p.n - 2;
  for (let k = 0, h = Math.min(Math.max(hint, 0), last); h - k >= 0 || h + k <= last; k++) {
    if (h + k <= last && dist2(p, h + k, x, y) <= max) return h + k;
    if (h - k >= 0 && dist2(p, h - k, x, y) <= max) return h - k;
  }
  return -1;
}

/** Abstand zweier Punkte in m: Punkt i von a, Punkt j von b */
export function gap(a: Path, i: number, b: Path, j: number) {
  return Math.hypot(a.xy[2 * i] - b.xy[2 * j], a.xy[2 * i + 1] - b.xy[2 * j + 1]) * a.scale;
}

/** Punkt nach dem Anteil f (0–1) der Strecke */
export function indexAt(p: Path, f: number) {
  const want = p.cum[p.n - 1] * f;
  let lo = 0;
  let hi = p.n - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (p.cum[mid] < want) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
