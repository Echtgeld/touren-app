import { collectionsOfTour, deleteTour, getSetting, getTour, setSetting, setTourCollections, type Tour, updateTourInfo } from './db';
import { boxOf } from './mapFit';

/** So viel der kürzeren Aufzeichnung muss in der Zeit der anderen liegen */
const OVERLAP = 0.5;

const endOf = (t: Tour) => Math.max(t.ended_at ?? 0, t.started_at + 1);
const pairKey = (a: Tour, b: Tour) => [a.started_at, b.started_at].sort((x, y) => x - y).join('-');

function ignored(): Set<string> {
  try {
    return new Set(JSON.parse(getSetting('notDouble') || '[]') as string[]);
  } catch {
    return new Set();
  }
}

/** Liegen beide in derselben Gegend? Sonst passt nur die Uhrzeit zufällig, z. B. bei einer Tour von jemand anderem */
function sameArea(a: Tour, b: Tour) {
  const [x, y] = [a, b].map((t) => boxOf(t.line ? (JSON.parse(t.line) as number[][]) : []));
  if (!x || !y) return false;
  const gap = 0.01; // etwa 1 km
  return x[0] <= y[2] + gap && y[0] <= x[2] + gap && x[1] <= y[3] + gap && y[1] <= x[3] + gap;
}

/** Touren, die zur gleichen Zeit in derselben Gegend mehrfach vorhanden sind, neueste zuerst. Es wird nichts verändert. */
export function findDuplicates(tours: Tour[]): Tour[][] {
  const list = [...tours].sort((a, b) => a.started_at - b.started_at);
  const skip = ignored();
  const group = new Map<number, Tour[]>();
  let open: Tour[] = [];
  for (const t of list) {
    open = open.filter((o) => endOf(o) > t.started_at);
    for (const o of open) {
      const both = Math.min(endOf(o), endOf(t)) - t.started_at;
      const shorter = Math.min(endOf(o) - o.started_at, endOf(t) - t.started_at);
      if (both < OVERLAP * shorter || skip.has(pairKey(o, t)) || !sameArea(o, t)) continue;
      const a = group.get(o.id) ?? [o];
      const b = group.get(t.id) ?? [t];
      if (a === b) continue;
      const joined = [...a, ...b];
      for (const x of joined) group.set(x.id, joined);
    }
    open.push(t);
  }
  return [...new Set(group.values())].map((g) => g.sort((a, b) => a.started_at - b.started_at)).sort((a, b) => b[0].started_at - a[0].started_at);
}

/** Als verschiedene Touren merken, sie werden nicht mehr gezeigt */
export function keepAll(group: Tour[]) {
  const keys = ignored();
  group.forEach((a, i) => group.slice(i + 1).forEach((b) => keys.add(pairKey(a, b))));
  setSetting('notDouble', JSON.stringify([...keys]));
}

/** Eine Tour behalten, die anderen löschen. Sammlungen, Sterne und Notiz der gelöschten gehen auf sie über, wo sie fehlen. */
export function keepOnly(keep: Tour, group: Tour[]) {
  const rest = group.filter((t) => t.id !== keep.id);
  const mine = getTour(keep.id);
  if (!mine) return;
  const cols = new Set([...collectionsOfTour(keep.id), ...rest.flatMap((t) => collectionsOfTour(t.id))]);
  const rating = mine.rating ?? rest.find((t) => t.rating)?.rating ?? null;
  const notes = mine.notes || rest.find((t) => t.notes)?.notes || '';
  if (rating !== mine.rating || notes !== (mine.notes ?? '')) updateTourInfo(mine.id, mine.name, notes, rating, mine.sport);
  if (cols.size !== collectionsOfTour(keep.id).length) setTourCollections(keep.id, [...cols]);
  for (const t of rest) deleteTour(t.id);
}
