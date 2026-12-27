import type { TrackPoint } from './geo';

/** Ein Gipfel aus OpenStreetMap: [osmId, Breite, Länge, Höhe|null, Name], nach Breite sortiert */
type RawPeak = [number, number, number, number | null, string];

export type Peak = { id: number; lat: number; lon: number; ele: number | null; name: string };
export type PeakVisit = Peak & { t: number };

/** Ein Gipfel zählt als erreicht, wenn die Tour näher als so viele Meter vorbeiführt */
export const PEAK_RADIUS = 50;

let cache: RawPeak[] | null = null;
function allPeaks(): RawPeak[] {
  // Erst bei Bedarf laden: Deutschland, Österreich, Schweiz, Südtirol (OpenStreetMap, liegt in der App)
  if (!cache) cache = require('../../assets/peaks.json') as RawPeak[];
  return cache;
}

/** Erster Index mit Breite >= lat (binäre Suche) */
function lowerBound(list: RawPeak[], lat: number) {
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid][1] < lat) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** Abstand Punkt–Strecke in Metern (flache Näherung, auf kurze Distanzen genau genug) */
function distToSegment(pLat: number, pLon: number, a: TrackPoint, b: TrackPoint) {
  const k = Math.cos((pLat * Math.PI) / 180) * 111_320;
  const ax = (a.lon - pLon) * k;
  const ay = (a.lat - pLat) * 110_574;
  const bx = (b.lon - pLon) * k;
  const by = (b.lat - pLat) * 110_574;
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const u = len > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
  return { d: Math.hypot(ax + u * dx, ay + u * dy), u };
}

/** Alle Gipfel, an denen die Tour vorbeiführt, in der Reihenfolge, in der sie erreicht wurden */
export function findPeaks(points: TrackPoint[]): PeakVisit[] {
  if (points.length === 0) return [];
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (const p of points) {
    if (p.acc != null && p.acc > 35) continue;
    minLat = Math.min(minLat, p.lat);
    maxLat = Math.max(maxLat, p.lat);
    minLon = Math.min(minLon, p.lon);
    maxLon = Math.max(maxLon, p.lon);
  }
  if (!Number.isFinite(minLat)) return [];
  const pad = 0.001; // etwa 100 m
  let list: RawPeak[];
  try {
    list = allPeaks();
  } catch {
    return [];
  }
  const out: PeakVisit[] = [];
  for (let i = lowerBound(list, minLat - pad); i < list.length && list[i][1] <= maxLat + pad; i++) {
    const [id, lat, lon, ele, name] = list[i];
    if (lon < minLon - pad || lon > maxLon + pad) continue;
    let best = Infinity;
    let bestT = 0;
    for (let j = 0; j < points.length; j++) {
      const a = points[j];
      if (a.acc != null && a.acc > 35) continue;
      const b = points[j + 1];
      if (b && b.seg === a.seg && !(b.acc != null && b.acc > 35)) {
        const { d, u } = distToSegment(lat, lon, a, b);
        if (d < best) {
          best = d;
          bestT = a.t + u * (b.t - a.t);
        }
      } else {
        const { d } = distToSegment(lat, lon, a, a);
        if (d < best) {
          best = d;
          bestT = a.t;
        }
      }
    }
    if (best <= PEAK_RADIUS) out.push({ id, lat, lon, ele, name, t: Math.round(bestT) });
  }
  return out.sort((a, b) => a.t - b.t);
}

/** Zwei Listen zusammenführen, jeder Gipfel einmal, nach Zeit sortiert. Bei doppelten gilt der Eintrag aus `a`. */
export function mergePeaks(a: PeakVisit[], b: PeakVisit[]): PeakVisit[] {
  const seen = new Set(a.map((p) => p.id));
  const more = b.filter((p) => !seen.has(p.id));
  return more.length ? [...a, ...more].sort((x, y) => x.t - y.t) : a;
}

/** Gipfel im Kartenausschnitt [West, Süd, Ost, Nord], höchste zuerst, höchstens max Stück */
export function peaksInBounds(b: [number, number, number, number], max = 150): Peak[] {
  let list: RawPeak[];
  try {
    list = allPeaks();
  } catch {
    return [];
  }
  const out: Peak[] = [];
  for (let i = lowerBound(list, b[1]); i < list.length && list[i][1] <= b[3]; i++) {
    const [id, lat, lon, ele, name] = list[i];
    if (lon < b[0] || lon > b[2] || !name) continue;
    out.push({ id, lat, lon, ele, name });
  }
  out.sort((a, b2) => (b2.ele ?? 0) - (a.ele ?? 0));
  return out.slice(0, max);
}

/** Gipfel, die höchstens `km` Kilometer neben der Strecke ([lon, lat]) liegen, höchste zuerst */
export function peaksNearLine(line: readonly (readonly number[])[], km: number): Peak[] {
  if (line.length === 0) return [];
  // Punkte auf etwa ein Zwanzigstel des Abstands ausdünnen, sonst dauert es bei langen Touren
  const step = (km * 1000) / 20;
  const pts: TrackPoint[] = [];
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [lon, lat] of line) {
    w = Math.min(w, lon); e = Math.max(e, lon); s = Math.min(s, lat); n = Math.max(n, lat);
    const last = pts[pts.length - 1];
    if (last && Math.hypot((lon - last.lon) * Math.cos((lat * Math.PI) / 180) * 111_320, (lat - last.lat) * 110_574) < step) continue;
    pts.push({ lat, lon } as TrackPoint);
  }
  const dLat = (km * 1000) / 110_574;
  const dLon = dLat / Math.cos((Math.max(Math.abs(s), Math.abs(n)) * Math.PI) / 180);
  return peaksInBounds([w - dLon, s - dLat, e + dLon, n + dLat], Infinity).filter((p) =>
    pts.some((a, i) => distToSegment(p.lat, p.lon, a, pts[i + 1] ?? a).d <= km * 1000),
  );
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/ß/g, 'ss');

/** Gipfel nach Namen suchen (ohne Internet). Treffer am Wortanfang und in der Nähe zuerst. */
export function searchPeaks(q: string, near: [number, number] | null, max = 8): Peak[] {
  const needle = norm(q.trim());
  if (needle.length < 2) return [];
  let list: RawPeak[];
  try {
    list = allPeaks();
  } catch {
    return [];
  }
  const hits: { p: Peak; score: number }[] = [];
  for (const [id, lat, lon, ele, name] of list) {
    if (!name) continue;
    const n = norm(name);
    const at = n.indexOf(needle);
    if (at < 0) continue;
    const dist = near ? Math.hypot((lon - near[0]) * Math.cos((lat * Math.PI) / 180), lat - near[1]) : 0;
    const score = (at === 0 ? 0 : 1000) + (n === needle ? -500 : 0) + dist * 50;
    hits.push({ p: { id, lat, lon, ele, name }, score });
  }
  return hits
    .sort((a, b) => a.score - b.score)
    .slice(0, max)
    .map((h) => h.p);
}
