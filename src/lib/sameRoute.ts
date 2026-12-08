// „Diese Strecke“: andere Fahrten auf (fast) derselben Strecke finden.
// Gleich gilt: gleiche Sportart, Start und Ziel je höchstens 300 m auseinander,
// Distanz ± 10 % und mindestens 90 % der Punkte höchstens 50 m von der anderen Linie entfernt.
// Auch in umgekehrter Richtung gefahren zählt.
import type { Tour } from './db';
import { haversine } from './geo';

type Pt = [number, number];

const END_LIMIT = 300;
const LINE_LIMIT = 50;
const SHARE = 0.9;

export type SameRun = { tour: Tour; reversed: boolean };

function d(a: Pt, b: Pt) {
  return haversine(a[1], a[0], b[1], b[0]);
}

/** Abstand eines Punkts zur Linie (Meter, flach genähert) */
function distToLine(p: Pt, line: Pt[]) {
  const kx = 111320 * Math.cos((p[1] * Math.PI) / 180);
  const ky = 110540;
  let best = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    const ax = (line[i][0] - p[0]) * kx;
    const ay = (line[i][1] - p[1]) * ky;
    const dx = (line[i + 1][0] - line[i][0]) * kx;
    const dy = (line[i + 1][1] - line[i][1]) * ky;
    const len = dx * dx + dy * dy;
    const f = len > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
    const x = ax + dx * f;
    const y = ay + dy * f;
    const dist = x * x + y * y;
    if (dist < best) best = dist;
  }
  return Math.sqrt(best);
}

function covered(a: Pt[], b: Pt[]) {
  let ok = 0;
  for (const p of a) if (distToLine(p, b) <= LINE_LIMIT) ok++;
  return ok / a.length >= SHARE;
}

function parse(t: Tour): Pt[] | null {
  try {
    const l = t.line ? (JSON.parse(t.line) as number[][]) : null;
    return l && l.length >= 2 ? l.map((p) => [p[0], p[1]] as Pt) : null;
  } catch {
    return null;
  }
}

/** Alle Fahrten auf derselben Strecke wie base (base selbst eingeschlossen), neueste zuerst */
export function findSameRoute(base: Tour, tours: Tour[]): SameRun[] {
  const a = parse(base);
  if (!a || base.distance < 300) return [{ tour: base, reversed: false }];
  const aS = a[0];
  const aE = a[a.length - 1];
  const loop = d(aS, aE) < END_LIMIT;
  const out: SameRun[] = [];
  for (const t of tours) {
    if (t.id === base.id) {
      out.push({ tour: t, reversed: false });
      continue;
    }
    if (t.sport !== base.sport || !t.ended_at) continue;
    if (Math.abs(t.distance - base.distance) > base.distance * 0.1) continue;
    const b = parse(t);
    if (!b) continue;
    const bS = b[0];
    const bE = b[b.length - 1];
    const same = d(aS, bS) <= END_LIMIT && d(aE, bE) <= END_LIMIT;
    const rev = d(aS, bE) <= END_LIMIT && d(aE, bS) <= END_LIMIT;
    if (!same && !rev) continue;
    if (!covered(a, b) || !covered(b, a)) continue;
    let reversed = !same;
    if (loop) {
      // Rundtour: Richtung am Punkt nach einem Viertel der Strecke erkennen
      const q = a[Math.floor(a.length / 4)];
      const bq = b[Math.floor(b.length / 4)];
      const b3q = b[Math.floor((b.length * 3) / 4)];
      reversed = d(q, b3q) < d(q, bq);
    }
    out.push({ tour: t, reversed });
  }
  return out.sort((x, y) => y.tour.started_at - x.tour.started_at);
}
