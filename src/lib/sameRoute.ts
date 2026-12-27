// Gleiche Strecken finden: Touren in Gruppen einteilen („Meine Strecken“, „Diese Strecke“).
// Gleich gilt: gleiche Sportart, Start und Ziel je höchstens 300 m auseinander, Distanz ± 10 % und mindestens 95 %
// der Punkte höchstens 50 m von der anderen Linie entfernt. Alle vier Werte sind einstellbar („Gleiche Strecke“).
// Hin- und Rückrichtung sind getrennte Strecken, weil bergauf und bergab nicht vergleichbar sind.
import type { Tour } from './db';
import { getDefault } from './defaults';
import { gap, indexAt, near, type Path, toPath } from './path';

/** Die eingestellten Werte: Meter zwischen Start und Ziel, Meter neben dem Weg, Anteil des Wegs, Abweichung der Distanz */
const readLimits = () => ({
  ends: Number(getDefault('sameEnds')),
  way: Number(getDefault('sameWay')),
  share: Number(getDefault('sameRoute')) / 100,
  length: Number(getDefault('sameLength')) / 100,
});
let limits = { ends: 300, way: 50, share: 0.95, length: 0.1 };

/** Erklärung unter der Liste, mit den eingestellten Werten */
export function sameText() {
  const l = readLimits();
  return `Gleiche Sportart, Start und Ziel je höchstens ${l.ends.toLocaleString('de-DE')} m auseinander, Distanz ± ${Math.round(l.length * 100)} % und mindestens ${Math.round(l.share * 100)} % des Wegs höchstens ${l.way} m daneben. Ändern kannst du das in den Einstellungen unter „Gleiche Strecke“.`;
}
const MIN_DISTANCE = 300;

export type RouteGroup = {
  /** typische Fahrt, an deren Weg die anderen gemessen werden */
  base: Tour;
  /** alle Fahrten in dieser Richtung, neueste zuerst */
  runs: Tour[];
  /** Fahrten auf derselben Strecke in Gegenrichtung, neueste zuerst */
  opposite: Tour[];
};

/** Anteil der Punkte von a, die höchstens limit Meter neben b liegen. Unter `min` wird abgebrochen (0). */
function share(a: Path, b: Path, limit: number, min = 0) {
  // Höchstens etwa 100 Punkte prüfen, das reicht für den Anteil und bleibt auch bei vielen Touren schnell
  const step = Math.max(1, Math.floor(a.n / 100));
  const total = Math.ceil(a.n / step);
  let misses = 0;
  let hint = 0;
  for (let i = 0; i < a.n; i += step) {
    const hit = near(b, a.xy[2 * i], a.xy[2 * i + 1], limit, hint);
    if (hit >= 0) hint = hit;
    else if (1 - ++misses / total < min) return 0;
  }
  return 1 - misses / total;
}

/** Genug Punkte von a liegen an b */
const covered = (a: Path, b: Path) => share(a, b, limits.way, limits.share - 1e-9) > 0;

type Relation = 0 | 1 | -1;

/** 1 = gleiche Strecke, -1 = gleiche Strecke in Gegenrichtung, 0 = andere Strecke */
function relate(a: Path, b: Path): Relation {
  const [aE, bE] = [a.n - 1, b.n - 1];
  const same = gap(a, 0, b, 0) <= limits.ends && gap(a, aE, b, bE) <= limits.ends;
  const rev = gap(a, 0, b, bE) <= limits.ends && gap(a, aE, b, 0) <= limits.ends;
  if ((!same && !rev) || !covered(a, b) || !covered(b, a)) return 0;
  if (!same) return -1;
  if (!rev) return 1;
  // Start und Ziel am selben Ort: unterwegs vergleichen, wo beide nach gleicher Strecke waren.
  // Hin und auf demselben Weg zurück sieht in beiden Richtungen gleich aus und zählt als gleich.
  let fwd = 0;
  let back = 0;
  for (let k = 1; k <= 9; k++) {
    const i = indexAt(a, k / 10);
    fwd += gap(a, i, b, indexAt(b, k / 10));
    back += gap(a, i, b, indexAt(b, 1 - k / 10));
  }
  return fwd > 900 && back < fwd / 2 ? -1 : 1;
}

/* Linien und Vergleiche merken, damit nach einer neuen Tour nur diese verglichen wird */
type Shape = { line: string; path: Path | null; key: number };
const shapes = new Map<number, Shape>();
const relations = new Map<string, Relation>();
let nextKey = 0;

function shapeOf(t: Tour): Shape {
  const line = t.line ?? '';
  const old = shapes.get(t.id);
  if (old?.line === line) return old;
  let path: Path | null = null;
  try {
    const l = line ? (JSON.parse(line) as number[][]) : [];
    if (l.length >= 2) path = toPath(l);
  } catch {
    // ohne lesbare Linie kein Vergleich
  }
  const s = { line, path, key: nextKey++ };
  shapes.set(t.id, s);
  return s;
}

function relation(a: Tour, b: Tour): Relation {
  if (a.sport !== b.sport || Math.abs(a.distance - b.distance) > limits.length * Math.max(a.distance, b.distance)) return 0;
  const [sa, sb] = [shapeOf(a), shapeOf(b)];
  if (!sa.path || !sb.path) return 0;
  const key = sa.key < sb.key ? `${sa.key}-${sb.key}` : `${sb.key}-${sa.key}`;
  let r = relations.get(key);
  if (r == null) relations.set(key, (r = relate(sa.path, sb.path)));
  return r;
}

let last: { sig: string; groups: { base: number; runs: number[]; opposite: number[] }[] } | null = null;

/** Alle Strecken, auch die nur einmal gefahrenen. Jede Tour gehört zu genau einer Strecke. */
export function groupRoutes(all: Tour[]): RouteGroup[] {
  const wanted = readLimits();
  if (JSON.stringify(wanted) !== JSON.stringify(limits)) {
    limits = wanted;
    relations.clear();
    last = null;
  }
  const tours = [...all].sort((a, b) => b.started_at - a.started_at);
  const byId = new Map(tours.map((t) => [t.id, t]));
  const sig = tours.map((t) => `${shapeOf(t).key}:${t.sport}:${t.distance}`).join();
  if (last?.sig !== sig) last = { sig, groups: build(tours) };
  const get = (ids: number[]) => ids.map((id) => byId.get(id)!);
  return last.groups.map((g) => ({ base: byId.get(g.base)!, runs: get(g.runs), opposite: get(g.opposite) }));
}

/** So viele der neuesten Fahrten entscheiden, welche typisch ist */
const VOTERS = 8;
/** Näher als das gilt eine Fahrt bei dieser Wahl als „auf demselben Weg“ (m) */
const SAME_WAY = 30;

/** Typische Fahrt: die, deren Weg die anderen am ehesten folgen. So wird keine Fahrt mit Umweg zum Maßstab. */
function typical(list: number[], tours: Tour[]) {
  const voters = list.slice(0, VOTERS);
  if (voters.length < 3) return voters[0];
  const paths = voters.map((i) => shapeOf(tours[i]).path);
  const score = voters.map(() => 0);
  paths.forEach((a, i) =>
    paths.forEach((b, j) => {
      if (i === j || !a || !b) return;
      const s = share(a, b, SAME_WAY);
      score[i] += s;
      score[j] += s;
    }),
  );
  let best = 0;
  score.forEach((s, i) => s > score[best] + 0.01 && (best = i));
  return voters[best];
}

/**
 * Touren einteilen. Verglichen wird nur mit einem Vorbild je Strecke, nicht jede Tour mit jeder. Das ist schnell
 * und verkettet nicht: Bei langsam wachsenden Runden landen 5 und 8 km sonst in einer Gruppe.
 */
function build(tours: Tour[]) {
  type Draft = { lead: number; list: number[] };
  const same = (i: number, j: number) => relation(tours[i], tours[j]) === 1;
  const collect = (ids: number[], drafts: Draft[]) => {
    for (const i of ids) {
      const g = drafts.find((x) => same(x.lead, i));
      if (g) g.list.push(i);
      else drafts.push({ lead: i, list: [i] });
    }
    return drafts;
  };
  const byAge = (a: number, b: number) => a - b; // tours ist nach Datum sortiert, neueste zuerst
  const bySize = (a: Draft, b: Draft) => b.list.length - a.list.length;
  const all = tours.flatMap((t, i) => (t.distance >= MIN_DISTANCE ? [i] : []));

  // Erst grob mit der jeweils neuesten Tour als Vorbild, dann noch einmal mit der typischen
  const leads = collect(all, []).filter((g) => g.list.length > 1).sort(bySize).map((g) => typical(g.list, tours));
  const drafts = leads.map<Draft>((lead) => ({ lead, list: [lead] }));
  collect(all.filter((i) => !leads.includes(i)), drafts);

  // Einzelne Touren, die zu einer anderen Fahrt passen, aber nicht zum Vorbild, kommen zu deren Strecke
  drafts.sort(bySize);
  for (const g of drafts) {
    if (g.list.length !== 1) continue;
    const to = drafts.find((x) => x !== g && x.list.some((j) => same(j, g.lead)));
    if (to) to.list.push(...g.list.splice(0));
  }
  const done = drafts.filter((g) => g.list.length).map((g) => {
    const list = g.list.sort(byAge);
    return { lead: typical(list, tours), list };
  });
  tours.forEach((t, i) => t.distance < MIN_DISTANCE && done.push({ lead: i, list: [i] }));

  const ids = (list: number[]) => list.sort(byAge).map((i) => tours[i].id);
  return done.map((g) => ({
    base: tours[g.lead].id,
    runs: ids(g.list),
    opposite: ids(done.filter((x) => x !== g && relation(tours[g.lead], tours[x.lead]) === -1).flatMap((x) => x.list)),
  }));
}

/**
 * Strecken mit mindestens zwei Fahrten, die häufigsten zuerst. `counts`: nur diese Touren zählen (gewählter Zeitraum,
 * Sportart, Sammlung). Eingeteilt werden trotzdem immer alle, damit eine Strecke in jedem Zeitraum dieselbe bleibt.
 */
export function repeatedRoutes(tours: Tour[], counts?: (t: Tour) => boolean): RouteGroup[] {
  return groupRoutes(tours)
    .map((g) => (counts ? { ...g, runs: g.runs.filter(counts), opposite: g.opposite.filter(counts) } : g))
    .filter((g) => g.runs.length > 1)
    .sort((a, b) => b.runs.length - a.runs.length || b.runs[0].started_at - a.runs[0].started_at);
}

/** Strecke, zu der eine Tour gehört */
export function routeOf(tourId: number, tours: Tour[]): RouteGroup | null {
  return groupRoutes(tours).find((g) => g.runs.some((t) => t.id === tourId)) ?? null;
}

/** Name einer Strecke: der häufigste Tourname, bei Gleichstand der neueste */
export function routeName(g: RouteGroup) {
  const n = new Map<string, number>();
  for (const t of g.runs) n.set(t.name, (n.get(t.name) ?? 0) + 1);
  let best = g.runs[0].name;
  for (const [name, k] of n) if (k > n.get(best)!) best = name;
  return best;
}

/** Schnellste Fahrt nach Bewegungszeit (Importe ohne Zeiten zählen nicht) */
export function fastest(runs: Tour[]): Tour | null {
  return runs.reduce<Tour | null>((a, t) => (t.moving_time > 0 && (!a || t.moving_time < a.moving_time) ? t : a), null);
}
