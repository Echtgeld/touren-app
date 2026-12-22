// Fahrten derselben Strecke vergleichen: Abweichungen in der Streckenführung und Zeitabstand unterwegs.
import { getPoints, type Tour } from './db';
import { haversine, type ProfilePoint, usablePoints } from './geo';
import { near, type Path, toPath } from './path';

type Coord = [number, number];
/** Genaue Spur einer Fahrt, auf einen Punkt je etwa 10 m ausgedünnt */
export type Track = { lines: Coord[][]; coords: Coord[]; path: Path };

const STEP = 10;
/** Ab diesem Abstand zur üblichen Strecke gilt ein Stück als anderer Weg, sofern es lang genug ist (GPS schwankt um einige Meter) */
const OFF_LIMIT = 30;
const OFF_LENGTH = 100;

const tracks = new Map<number, { line: string | null; track: Track }>();

export function loadTrack(tour: Tour): Track {
  const old = tracks.get(tour.id);
  if (old && old.line === tour.line) return old.track;
  const lines: Coord[][] = [];
  const pts = usablePoints(getPoints(tour.id));
  pts.forEach((p, i) => {
    const prev = pts[i - 1];
    if (!prev || prev.seg !== p.seg) lines.push([]);
    const l = lines[lines.length - 1];
    const q = l[l.length - 1];
    const end = pts[i + 1]?.seg !== p.seg;
    if (!q || end || haversine(q[1], q[0], p.lat, p.lon) >= STEP) l.push([p.lon, p.lat]);
  });
  const coords = lines.flat();
  const track = { lines: lines.filter((l) => l.length > 1), coords, path: toPath(coords) };
  tracks.set(tour.id, { line: tour.line, track });
  return track;
}

/** Stücke von `track`, die neben der üblichen Strecke `ref` verlaufen, und ihre Länge in m */
export function deviations(track: Track, ref: Track): { lines: Coord[][]; length: number } {
  const { path, coords } = track;
  const lines: Coord[][] = [];
  let length = 0;
  if (path.n < 2 || ref.path.n < 2) return { lines, length };
  let hint = 0;
  let from = -1;
  const flush = (to: number) => {
    if (from < 0) return;
    // je ein Punkt mehr, damit das Stück an die gemeinsame Strecke anschließt
    const a = Math.max(0, from - 1);
    const b = Math.min(path.n - 1, to);
    const len = path.cum[b] - path.cum[a];
    if (len >= OFF_LENGTH) {
      lines.push(coords.slice(a, b + 1));
      length += len;
    }
    from = -1;
  };
  for (let i = 0; i < path.n; i++) {
    const hit = near(ref.path, path.xy[2 * i], path.xy[2 * i + 1], OFF_LIMIT, hint);
    if (hit < 0) {
      if (from < 0) from = i;
    } else {
      hint = hit;
      flush(i);
    }
  }
  flush(path.n - 1);
  return { lines, length };
}

/** Beide Fahrten nehmen denselben Weg, auch wenn der von der üblichen Strecke abweicht */
export function sameWay(a: Track, b: Track) {
  return deviations(a, b).length === 0 && deviations(b, a).length === 0;
}

/** Eine Stelle der Strecke bei beiden Fahrten. x = Distanz der ersten Fahrt. */
export type Sample = {
  x: number;
  a: ProfilePoint;
  b: ProfilePoint;
  /** Bewegungszeit bis hierher in s */
  ta: number;
  tb: number;
};

const SAMPLES = 400;
/** Weiter auseinander (m) fahren beide auf verschiedenen Wegen, dort gibt es keine gemeinsame Stelle */
const APART = 20;

/**
 * Beide Fahrten Stelle für Stelle zuordnen. Gesucht wird jeweils die Stelle von b, die am nächsten
 * liegt, aber nur vorwärts und in der Nähe der erwarteten Distanz. So wird bei Wegen, die hin und zurück
 * gleich sind, die Richtung nicht verwechselt. Auf verschiedenen Wegen wird zwischen Trennung und
 * Wiedersehen gleichmäßig verteilt, sonst spränge der Zeitabstand am Ende eines Umwegs.
 */
export function align(a: ProfilePoint[], b: ProfilePoint[]): Sample[] {
  if (a.length < 2 || b.length < 2) return [];
  const pa = toPath(a.map((p) => [p.lon, p.lat]));
  const pb = toPath(b.map((p) => [p.lon, p.lat]));
  const la = a[a.length - 1].d;
  const lb = b[b.length - 1].d;
  if (la <= 0 || lb <= 0) return [];
  const window = Math.max(300, 0.12 * lb);
  // 1. Zu jeder Stelle von a die Distanz auf b suchen
  const match: { d: number; off: number }[] = [];
  const xs = Array.from({ length: SAMPLES + 1 }, (_, k) => (la * k) / SAMPLES);
  let i = 0;
  let lo = 0;
  for (const [k, x] of xs.entries()) {
    if (k === 0 || k === SAMPLES) {
      match.push({ d: k ? lb : 0, off: 0 });
      continue;
    }
    while (i < a.length - 2 && a[i + 1].d < x) i++;
    const f = part(a[i].d, a[i + 1].d, x);
    const px = pa.xy[2 * i] + (pa.xy[2 * i + 2] - pa.xy[2 * i]) * f;
    const py = pa.xy[2 * i + 1] + (pa.xy[2 * i + 3] - pa.xy[2 * i + 1]) * f;
    const at = match[k - 1].d;
    const expected = at + lb / SAMPLES;
    while (lo < b.length - 2 && b[lo + 1].d < at) lo++;
    let best = Infinity;
    let hit = { d: at, off: Infinity };
    for (let s = lo; s < b.length - 1 && b[s].d <= expected + window; s++) {
      const [dx, dy] = [pb.xy[2 * s + 2] - pb.xy[2 * s], pb.xy[2 * s + 3] - pb.xy[2 * s + 1]];
      const len = dx * dx + dy * dy;
      const g = len > 0 ? Math.max(0, Math.min(1, ((px - pb.xy[2 * s]) * dx + (py - pb.xy[2 * s + 1]) * dy) / len)) : 0;
      const d = Math.max(at, b[s].d + (b[s + 1].d - b[s].d) * g);
      const off = Math.hypot(px - pb.xy[2 * s] - dx * g, py - pb.xy[2 * s + 1] - dy * g) * pb.scale;
      const cost = off + 0.05 * Math.abs(d - expected);
      if (cost < best) [best, hit] = [cost, { d, off }];
    }
    match.push(hit);
  }

  // 2. Getrennte Wege gleichmäßig verteilen
  for (let k = 1, from = 0; k <= SAMPLES; k++) {
    if (match[k].off > APART) continue;
    for (let m = from + 1; m < k; m++) match[m].d = match[from].d + ((match[k].d - match[from].d) * (m - from)) / (k - from);
    from = k;
  }

  // 3. Zeiten und Werte an den Stellen ablesen
  const reader = (pts: ProfilePoint[]) => {
    let n = 0;
    return (d: number) => {
      while (n < pts.length - 2 && pts[n + 1].d < d) n++;
      const f = part(pts[n].d, pts[n + 1].d, d);
      return { p: f < 0.5 ? pts[n] : pts[n + 1], t: pts[n].mt + (pts[n + 1].mt - pts[n].mt) * f };
    };
  };
  const [readA, readB] = [reader(a), reader(b)];
  return xs.map((x, k) => {
    const [ra, rb] = [readA(x), readB(match[k].d)];
    // am Ende die volle Bewegungszeit, auch wenn nach dem letzten Meter noch Punkte kommen
    return k === SAMPLES ? { x, a: ra.p, b: rb.p, ta: a[a.length - 1].mt, tb: b[b.length - 1].mt } : { x, a: ra.p, b: rb.p, ta: ra.t, tb: rb.t };
  });
}

function part(from: number, to: number, x: number) {
  return to > from ? Math.max(0, Math.min(1, (x - from) / (to - from))) : 0;
}

export type Stretch = { from: number; to: number; seconds: number };

/** Abschnitte (je ein Zehntel der Strecke), auf denen b gegenüber a am meisten Zeit gewonnen bzw. verloren hat */
export function bestAndWorst(s: Sample[]): { gained: Stretch | null; lost: Stretch | null } {
  const w = Math.round(s.length / 10);
  let gained: Stretch | null = null;
  let lost: Stretch | null = null;
  for (let i = 0; i + w < s.length; i++) {
    const seconds = s[i + w].ta - s[i + w].tb - (s[i].ta - s[i].tb);
    const at = { from: s[i].x, to: s[i + w].x, seconds };
    if (seconds >= 5 && seconds > (gained?.seconds ?? 0)) gained = at;
    if (seconds <= -5 && seconds < (lost?.seconds ?? 0)) lost = at;
  }
  return { gained, lost };
}
