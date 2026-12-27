import { haversine } from './geo';

/** Startpunkte der Touren je Zoomstufe zusammenfassen, für die Kartenansicht der Touren */
export type Start = { id: number; lon: number; lat: number };
/** Derselbe Startplatz, z. B. ein Parkplatz */
export type StartPlace = { lon: number; lat: number; ids: number[] };
export type StartGroup = StartPlace & { key: string; /** alle vom selben Startplatz, teilt sich also nicht weiter */ same: boolean };

/** So nah beieinander gilt es als derselbe Startplatz */
const SAME_PLACE = 100;
/** Näher als so viele Bildschirmpunkte: eine gemeinsame Zahl */
const RADIUS = 45;
/** Ab hier stehen alle Startplätze einzeln, denn 45 Bildschirmpunkte sind dann nur noch rund 35 m */
export const MAX_SPLIT = 16;

/** Startpunkte zu Startplätzen zusammenfassen, zuerst dort, wo die meisten Touren beginnen */
export function startPlaces(starts: Start[]): StartPlace[] {
  // Felder von gut 100 m, damit nur die Nachbarn verglichen werden
  const dLat = 0.001;
  const dLon = dLat / Math.max(0.1, Math.cos(((starts[0]?.lat ?? 0) * Math.PI) / 180));
  const cells = new Map<string, Start[]>();
  const at = (p: Start) => [Math.floor(p.lon / dLon), Math.floor(p.lat / dLat)] as const;
  for (const p of starts) {
    const key = at(p).join();
    const cell = cells.get(key);
    if (cell) cell.push(p);
    else cells.set(key, [p]);
  }
  const near = (p: Start) => {
    const [x, y] = at(p);
    const out: Start[] = [];
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const q of cells.get(`${x + i},${y + j}`) ?? []) if (haversine(p.lat, p.lon, q.lat, q.lon) <= SAME_PLACE) out.push(q);
    return out;
  };
  const taken = new Set<number>();
  const places: StartPlace[] = [];
  for (const { p, list } of starts.map((p) => ({ p, list: near(p) })).sort((a, b) => b.list.length - a.list.length || a.p.id - b.p.id)) {
    if (taken.has(p.id)) continue;
    const ids = list.filter((q) => !taken.has(q.id)).map((q) => q.id);
    ids.forEach((id) => taken.add(id));
    places.push({ lon: p.lon, lat: p.lat, ids });
  }
  return places;
}

function pixel(p: StartPlace, z: number): [number, number] {
  const size = 512 * 2 ** z;
  const s = Math.sin((p.lat * Math.PI) / 180);
  return [((p.lon + 180) / 360) * size, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size];
}

export function groupStarts(places: StartPlace[], zoom: number): StartGroup[] {
  const z = Math.min(MAX_SPLIT, Math.max(0, Math.floor(zoom)));
  const cells = new Map<string, { x: number; y: number; list: StartPlace[] }[]>();
  const groups: StartPlace[][] = [];
  for (const p of places) {
    const [x, y] = pixel(p, z);
    const cx = Math.floor(x / RADIUS);
    const cy = Math.floor(y / RADIUS);
    let best: StartPlace[] | null = null;
    let bestD = RADIUS;
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        for (const g of cells.get(`${cx + dx},${cy + dy}`) ?? []) {
          const d = Math.hypot(g.x - x, g.y - y);
          if (d < bestD) [bestD, best] = [d, g.list];
        }
      }
    }
    if (best) {
      best.push(p);
      continue;
    }
    const list = [p];
    groups.push(list);
    const key = `${cx},${cy}`;
    const cell = cells.get(key);
    if (cell) cell.push({ x, y, list });
    else cells.set(key, [{ x, y, list }]);
  }
  return groups.map((list) => {
    const ids = list.flatMap((p) => p.ids);
    return {
      key: `${ids[0]}-${ids.length}`,
      lon: list.reduce((s, p) => s + p.lon, 0) / list.length,
      lat: list.reduce((s, p) => s + p.lat, 0) / list.length,
      ids,
      same: list.length === 1,
    };
  });
}

/** Zoomstufe, ab der diese Startplätze getrennt erscheinen */
export function splitZoom(places: StartPlace[], zoom: number): number {
  for (let z = Math.floor(zoom) + 1; z < MAX_SPLIT; z++) if (groupStarts(places, z).length > 1) return z;
  return MAX_SPLIT;
}
