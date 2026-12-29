import { peakDist } from './peakMap';
import type { PeakView } from './peakList';
import type { Peak } from './peaks';

type At = readonly [number, number];
const at = (p: Peak): At => [p.lon, p.lat];

/** Bis zu so vielen Gipfeln werden alle Reihenfolgen durchgerechnet */
const EXACT = 8;

/**
 * Reihenfolge mit der kürzesten Strecke ab dem Start, gerechnet in Luftlinie.
 * Bei vielen Gipfeln: immer der nächste, danach Stücke umdrehen, solange es kürzer wird.
 */
export function shortestOrder(start: At, peaks: Peak[]): Peak[] {
  if (peaks.length < 2) return peaks;
  if (peaks.length <= EXACT) {
    let best = peaks;
    let bestLength = Infinity;
    const walk = (from: At, left: Peak[], done: Peak[], length: number) => {
      if (length >= bestLength) return;
      if (!left.length) {
        best = done;
        bestLength = length;
        return;
      }
      for (const p of left) walk(at(p), left.filter((x) => x !== p), [...done, p], length + peakDist(from, p));
    };
    walk(start, peaks, [], 0);
    return best;
  }
  const left = [...peaks];
  let order: Peak[] = [];
  let from = start;
  while (left.length) {
    left.sort((a, b) => peakDist(from, a) - peakDist(from, b));
    const next = left.shift()!;
    order.push(next);
    from = at(next);
  }
  const length = (list: Peak[]) => list.reduce((sum, p, i) => sum + peakDist(i ? at(list[i - 1]) : start, p), 0);
  for (let better = true; better; ) {
    better = false;
    for (let i = 0; i < order.length - 1; i++) {
      for (let j = i + 1; j < order.length; j++) {
        const turned = [...order.slice(0, i), ...order.slice(i, j + 1).reverse(), ...order.slice(j + 1)];
        if (length(turned) < length(order) - 0.5) {
          order = turned;
          better = true;
        }
      }
    }
  }
  return order;
}

/** Gipfel einer Planung: Wegpunkte (in der Liste schon angehakt) und was sonst an der Route liegt */
export type PlannedPeaks = { chosen: Peak[]; passed: ReadonlySet<number> };
export const NO_PLAN: PlannedPeaks = { chosen: [], passed: new Set() };
export const planPeaks = (chosen: Peak[], passed: Iterable<number>): PlannedPeaks => ({
  chosen: chosen.filter((p, i) => chosen.findIndex((x) => x.id === p.id) === i),
  passed: new Set(passed),
});

/**
 * Was die Gipfelkarte aus der Planung mitbekommt: ihre Gipfel, dazu aus der Gipfelliste die bisherige Auswahl,
 * den angetippten Gipfel und den Ausschnitt der Liste
 */
export type PeakHandover = { planned: PlannedPeaks; chosen?: Peak[]; pick?: Peak; view?: PeakView };
let handover: PeakHandover = { planned: NO_PLAN };
export const setHandover = (h: PeakHandover) => {
  handover = h;
};
export const getHandover = () => handover;

/** Gleiche Gipfel, egal in welcher Reihenfolge angehakt */
export const samePeaks = (a: Peak[], b: Peak[]) => a.length === b.length && a.every((p) => b.some((x) => x.id === p.id));

/** Auf der Gipfelkarte ausgesuchte Gipfel für die Planung, die darunter noch offen ist. null = nichts übernommen */
let handed: Peak[] | null = null;
export const handPeaks = (peaks: Peak[]) => {
  handed = peaks;
};
export function takePeaks(): Peak[] | null {
  const list = handed;
  handed = null;
  return list;
}
