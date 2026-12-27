import type { Plan, Tour } from './db';
import { near, type Path, toPath } from './path';

/**
 * Planung und Tour zusammenbringen: Eine Planung gilt als gemacht, wenn eine spätere Tour fast ganz auf ihr lag,
 * egal in welcher Richtung und ob sie nachgefahren wurde. Von Hand lässt sich das je Planung ändern (plans.done).
 */

/** So nah (m) an der Tour gilt ein Punkt der Planung als erreicht, und so viele davon müssen es sein */
const LIMIT = 60;
const SHARE = 0.85;
/** Länger als das ist es eine andere Tour, die nur zufällig hier entlangführte */
const longest = (plan: number) => plan * 1.5 + 1000;

const paths = new Map<string, { line: string; path: Path | null }>();
function pathOf(key: string, line: string | null): Path | null {
  const old = paths.get(key);
  if (old && old.line === line) return old.path;
  let path: Path | null = null;
  try {
    const l = JSON.parse(line ?? '[]') as number[][];
    if (l.length > 1) path = toPath(l);
  } catch {
    // ohne lesbare Linie kein Vergleich
  }
  paths.set(key, { line: line ?? '', path });
  return path;
}

function follows(plan: Path, tour: Path) {
  const step = Math.max(1, Math.floor(plan.n / 100));
  const total = Math.ceil(plan.n / step);
  let misses = 0;
  let hint = 0;
  for (let i = 0; i < plan.n; i += step) {
    const hit = near(tour, plan.xy[2 * i], plan.xy[2 * i + 1], LIMIT, hint);
    if (hit >= 0) hint = hit;
    else if (++misses / total > 1 - SHARE) return false;
  }
  return true;
}

const results = new Map<string, boolean>();

/** Passt diese Tour zu dieser Planung? `kindOf` trennt zu Fuß und Rad. */
export function tourMatchesPlan(t: Tour, p: Plan, kindOf: (sport: string) => string): boolean {
  if (t.started_at < p.created_at || t.distance < p.distance * SHARE * 0.9 || t.distance > longest(p.distance) || kindOf(t.sport) !== kindOf(p.sport)) return false;
  const key = `${p.id}:${p.line.length}:${p.distance}|${t.id}:${t.distance}`;
  let r = results.get(key);
  if (r == null) {
    const a = pathOf(`p${p.id}`, p.line);
    const b = pathOf(`t${t.id}`, t.line);
    results.set(key, (r = !!a && !!b && follows(a, b)));
  }
  return r;
}

/** Je Planung die Touren dazu, neueste zuerst. `tours` muss neueste zuerst sortiert sein. */
export function linkPlans(plans: Plan[], tours: Tour[], kindOf: (sport: string) => string): Map<number, Tour[]> {
  return new Map(plans.map((p) => [p.id, tours.filter((t) => tourMatchesPlan(t, p, kindOf))]));
}

/** Wann gemacht? Von Hand gesetzt geht vor, null = noch offen */
export const doneAt = (p: Plan, tours: Tour[]): number | null => (p.done != null ? p.done || null : (tours[0]?.started_at ?? null));
