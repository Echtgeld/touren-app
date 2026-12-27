/** Startpunkte der Touren je Zoomstufe zusammenfassen, für die Kartenansicht der Touren */
export type Start = { id: number; lon: number; lat: number };
export type StartGroup = { key: string; lon: number; lat: number; ids: number[] };

/** Näher als so viele Bildschirmpunkte: eine gemeinsame Zahl */
const RADIUS = 45;
/** Ab hier wird nicht weiter geteilt. Näher beieinander (rund 35 m) ist es derselbe Startplatz. */
export const MAX_SPLIT = 16;

function place(p: Start, z: number): [number, number] {
  const size = 512 * 2 ** z;
  const s = Math.sin((p.lat * Math.PI) / 180);
  return [((p.lon + 180) / 360) * size, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * size];
}

export function groupStarts(starts: Start[], zoom: number): StartGroup[] {
  const z = Math.min(MAX_SPLIT, Math.max(0, Math.floor(zoom)));
  const cells = new Map<string, { x: number; y: number; list: Start[] }[]>();
  const groups: Start[][] = [];
  for (const p of starts) {
    const [x, y] = place(p, z);
    const cx = Math.floor(x / RADIUS);
    const cy = Math.floor(y / RADIUS);
    let best: Start[] | null = null;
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
  return groups.map((list) => ({
    key: `${list[0].id}-${list.length}`,
    lon: list.reduce((s, p) => s + p.lon, 0) / list.length,
    lat: list.reduce((s, p) => s + p.lat, 0) / list.length,
    ids: list.map((p) => p.id),
  }));
}

/** Zoomstufe, ab der diese Touren getrennt erscheinen, null = gleicher Startplatz */
export function splitZoom(starts: Start[], zoom: number): number | null {
  for (let z = Math.floor(zoom) + 1; z <= MAX_SPLIT; z++) if (groupStarts(starts, z).length > 1) return z;
  return null;
}
