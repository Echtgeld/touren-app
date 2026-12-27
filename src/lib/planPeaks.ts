import { findPeaks, type PeakVisit } from './peaks';
import type { RoutePoint } from './routing';

const cache = new Map<string, PeakVisit[]>();

/** Gipfel, an denen eine geplante Route vorbeiführt, mit derselben Erkennung wie bei Touren, in der Reihenfolge der Route */
export const peaksOnLine = (line: RoutePoint[]): PeakVisit[] =>
  findPeaks(line.map((p, i) => ({ t: i, lat: p[1], lon: p[0], ele: null, acc: null, speed: null, seg: 0 })));

/** Dasselbe für eine gespeicherte Planung, gemerkt, damit die Liste schnell bleibt */
export function planPeaks(p: { id: number; line: string }): PeakVisit[] {
  const key = `${p.id}:${p.line.length}:${p.line.slice(-60)}`;
  let found = cache.get(key);
  if (!found) cache.set(key, (found = peaksOnLine(JSON.parse(p.line) as RoutePoint[])));
  return found;
}
