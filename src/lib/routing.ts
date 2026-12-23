import { haversine } from './geo';

/**
 * Tourplanung: Route zwischen Wegpunkten.
 * Mit „Wegen folgen“ fragt die App den kostenlosen Routendienst BRouter (brouter.de).
 * Dorthin gehen nur die gesetzten Wegpunkte, keine aufgezeichneten Touren.
 * Ohne Wegen folgen (oder ohne Netz) verbindet sie die Punkte mit geraden Linien.
 */

export type LngLat = [number, number];
export type RoutePoint = [number, number, number?];
/** Meter je Wegart (aus den OpenStreetMap-Angaben, die BRouter mitliefert) */
export type WayMix = { asphalt: number; schotter: number; pfad: number; unbekannt: number };
/** parts: Abschnitte der Linie, die Wegen folgen (routed) oder gerade sind (zum Zeichnen: gerade gestrichelt) */
export type RoutePart = { line: RoutePoint[]; routed: boolean };
export type RouteResult = { line: RoutePoint[]; distance: number; ascent: number; descent: number; duration: number; routed: boolean; ways?: WayMix | null; parts?: RoutePart[] };

export const WAY_KINDS: { key: keyof WayMix; label: string; color: string }[] = [
  { key: 'asphalt', label: 'Asphalt', color: '#8C929E' },
  { key: 'schotter', label: 'Schotter', color: '#CBC2B3' },
  { key: 'pfad', label: 'Pfad', color: '#BA925E' },
  { key: 'unbekannt', label: 'Unbekannt', color: '#7C7A75' },
];

/** Wegart aus den OSM-Merkmalen eines Abschnitts, z. B. „highway=track surface=gravel tracktype=grade2“ */
function wayKind(tags: string): keyof WayMix {
  const t: Record<string, string> = {};
  for (const kv of tags.split(' ')) {
    const i = kv.indexOf('=');
    if (i > 0) t[kv.slice(0, i)] = kv.slice(i + 1);
  }
  const surface = t.surface ?? '';
  const hw = t.highway ?? '';
  if (/^(asphalt|paved|concrete|paving_stones|sett|chipseal|concrete:plates|concrete:lanes)$/.test(surface)) return 'asphalt';
  if (/^(gravel|fine_gravel|compacted|unpaved|pebblestone|rock)$/.test(surface)) return 'schotter';
  if (/^(ground|dirt|earth|grass|mud|sand|woodchips|grass_paver)$/.test(surface)) return 'pfad';
  if (hw === 'path' || hw === 'footway' || hw === 'bridleway' || hw === 'steps' || t.sac_scale) return 'pfad';
  if (hw === 'track') return t.tracktype === 'grade1' ? 'asphalt' : t.tracktype === 'grade2' || t.tracktype === 'grade3' ? 'schotter' : t.tracktype ? 'pfad' : 'schotter';
  if (/^(primary|secondary|tertiary|residential|unclassified|service|living_street|trunk|cycleway|road)/.test(hw)) return 'asphalt';
  return 'unbekannt';
}

/** Wegarten aus der Tabelle „messages“ der BRouter-Antwort zusammenzählen */
function waysFrom(messages: unknown): WayMix | null {
  if (!Array.isArray(messages) || messages.length < 2) return null;
  const head = messages[0] as string[];
  const di = head.indexOf('Distance');
  const wi = head.indexOf('WayTags');
  if (di < 0 || wi < 0) return null;
  const mix: WayMix = { asphalt: 0, schotter: 0, pfad: 0, unbekannt: 0 };
  for (const row of messages.slice(1) as string[][]) {
    const d = Number(row[di]);
    if (!Number.isFinite(d) || d <= 0) continue;
    mix[wayKind(String(row[wi] ?? ''))] += d;
  }
  return mix.asphalt + mix.schotter + mix.pfad + mix.unbekannt > 0 ? mix : null;
}

/** BRouter-Profil je Sportart (Symbol der Sportart aus den Einstellungen) */
export function brouterProfile(sportIcon: string | undefined, sportName?: string): { profile: string; kind: 'fuss' | 'rad' } {
  // Rennrad: eigenes Profil, bevorzugt Asphalt
  if (sportIcon === 'road' || /renn|road/i.test(sportName ?? '')) return { profile: 'fastbike', kind: 'rad' };
  switch (sportIcon) {
    case 'bike':
    case 'mtb':
      return { profile: 'trekking', kind: 'rad' };
    default:
      return { profile: 'hiking-mountain', kind: 'fuss' };
  }
}

/** Gehzeit nach DIN 33466: 4 km/h, 300 Hm/h bergauf, 500 Hm/h bergab */
export function hikingTime(distance: number, ascent: number, descent: number) {
  const h = distance / 1000 / 4;
  const v = ascent / 300 + descent / 500;
  return (Math.max(h, v) + Math.min(h, v) / 2) * 3600;
}

/** Durchschnittstempo in der Ebene (km/h) je BRouter-Profil */
export const bikeSpeed = (profile: string) => (profile === 'fastbike' ? 25 : 15);

/** Fahrzeit grob: 15 km/h (Rennrad 25 km/h) plus 10 Minuten je 100 Hm */
export function bikeTime(distance: number, ascent: number, kmh = 15) {
  return (distance / 1000 / kmh) * 3600 + (ascent / 100) * 600;
}

function climb(line: RoutePoint[]) {
  let up = 0;
  let down = 0;
  let ref: number | null = null;
  for (const p of line) {
    const e = p[2];
    if (e == null) continue;
    if (ref == null) ref = e;
    else if (e - ref >= 4) {
      up += e - ref;
      ref = e;
    } else if (ref - e >= 4) {
      down += ref - e;
      ref = e;
    }
  }
  return { up, down };
}

function lengthOf(line: RoutePoint[]) {
  let d = 0;
  for (let i = 1; i < line.length; i++) d += haversine(line[i - 1][1], line[i - 1][0], line[i][1], line[i][0]);
  return d;
}

export function straightRoute(points: LngLat[], kind: 'fuss' | 'rad'): RouteResult {
  const line: RoutePoint[] = points.map((p) => [p[0], p[1]]);
  const distance = lengthOf(line);
  return { line, distance, ascent: 0, descent: 0, duration: kind === 'rad' ? bikeTime(distance, 0) : hikingTime(distance, 0, 0), routed: false };
}

/** Letzte Antworten: Die Vorschau zur roten Markierung und die Route danach fragen oft dasselbe */
const recentRoutes = new Map<string, RouteResult>();

export async function brouterRoute(points: LngLat[], profile: string, kind: 'fuss' | 'rad', signal?: AbortSignal): Promise<RouteResult> {
  const lonlats = points.map((p) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`).join('|');
  const url = `https://brouter.de/brouter?lonlats=${encodeURIComponent(lonlats)}&profile=${profile}&alternativeidx=0&format=geojson`;
  const known = recentRoutes.get(`${kind} ${url}`);
  if (known) return known;
  const res = await fetch(url, { signal });
  const text = await res.text();
  if (!res.ok || !text.trim().startsWith('{')) throw new Error(text.slice(0, 200) || `Fehler ${res.status}`);
  const json = JSON.parse(text) as GeoJSON.FeatureCollection<GeoJSON.LineString>;
  const f = json.features?.[0];
  if (!f) throw new Error('Keine Route gefunden');
  const line = f.geometry.coordinates.map((c) => [c[0], c[1], c[2]] as RoutePoint);
  const props = (f.properties ?? {}) as Record<string, string>;
  const ways = waysFrom((f.properties as Record<string, unknown> | null)?.messages);
  const distance = Number(props['track-length']) || lengthOf(line);
  const { up, down } = climb(line);
  const ascent = Number(props['filtered ascend']) || up;
  const duration = kind === 'rad' ? bikeTime(distance, ascent, bikeSpeed(profile)) : hikingTime(distance, ascent, down);
  const result: RouteResult = { line, distance, ascent, descent: down, duration, routed: true, ways };
  recentRoutes.set(`${kind} ${url}`, result);
  if (recentRoutes.size > 20) recentRoutes.delete(recentRoutes.keys().next().value!);
  return result;
}

/** Route aus einer fertigen Linie (GPX-Datei oder gefahrene Tour) */
export function routeFromLine(line: RoutePoint[], kind: 'fuss' | 'rad'): RouteResult {
  const distance = lengthOf(line);
  const { up, down } = climb(line);
  const hasEle = line.some((p) => p[2] != null);
  return {
    line,
    distance,
    ascent: up,
    descent: down,
    duration: kind === 'rad' ? bikeTime(distance, up) : hikingTime(distance, up, down),
    routed: hasEle,
  };
}

/** Wegpunkte aus einer Linie: Start, Ziel und dazwischen etwa alle 1–2 km, höchstens 25 */
export function waypointsFromLine(line: RoutePoint[]): LngLat[] {
  const total = lengthOf(line);
  const step = Math.max(1000, total / 24);
  const out: LngLat[] = [[line[0][0], line[0][1]]];
  let d = 0;
  for (let i = 1; i < line.length; i++) {
    d += haversine(line[i - 1][1], line[i - 1][0], line[i][1], line[i][0]);
    if (d >= step && i < line.length - 1) {
      out.push([line[i][0], line[i][1]]);
      d = 0;
    }
  }
  const last = line[line.length - 1];
  out.push([last[0], last[1]]);
  return out;
}

/** Linie auf höchstens max Punkte ausdünnen (für Speicher und Anzeige) */
export function thinLine(line: RoutePoint[], max = 3000): RoutePoint[] {
  if (line.length <= max) return line;
  const k = line.length / max;
  const out: RoutePoint[] = [];
  for (let i = 0; i < max; i++) out.push(line[Math.floor(i * k)]);
  out.push(line[line.length - 1]);
  return out;
}

/**
 * Route mit gemischten Abschnitten: straight[i] = Abschnitt von Punkt i-1 zu Punkt i als gerade Linie
 * (wie „Off-Grid“ bei Komoot). Aufeinanderfolgende Abschnitte, die Wegen folgen, gehen in einer Anfrage an BRouter.
 * Klappt BRouter nicht, wird der Abschnitt gerade gezeichnet und `failed` gesetzt.
 */
export async function mixedRoute(
  points: LngLat[],
  straight: boolean[],
  profile: string,
  kind: 'fuss' | 'rad',
  signal?: AbortSignal,
): Promise<RouteResult & { failed: boolean }> {
  const runs: { from: number; to: number; routed: boolean }[] = [];
  for (let i = 1; i < points.length; i++) {
    const routed = !straight[i];
    const last = runs[runs.length - 1];
    if (last && last.routed === routed) last.to = i;
    else runs.push({ from: i - 1, to: i, routed });
  }
  let failed = false;
  const results = await Promise.all(
    runs.map(async (r) => {
      const pts = points.slice(r.from, r.to + 1);
      if (!r.routed) return straightRoute(pts, kind);
      try {
        return await brouterRoute(pts, profile, kind, signal);
      } catch (e) {
        if (signal?.aborted) throw e;
        failed = true;
        return straightRoute(pts, kind);
      }
    }),
  );
  const line: RoutePoint[] = [];
  const parts: RoutePart[] = [];
  let distance = 0, ascent = 0, descent = 0;
  let ways: WayMix | null = null;
  results.forEach((res, k) => {
    line.push(...(k === 0 ? res.line : res.line.slice(1)));
    parts.push({ line: res.line, routed: res.routed });
    distance += res.distance;
    ascent += res.ascent;
    descent += res.descent;
    if (res.ways) {
      ways ??= { asphalt: 0, schotter: 0, pfad: 0, unbekannt: 0 };
      for (const key of Object.keys(res.ways) as (keyof WayMix)[]) ways[key] += res.ways[key];
    }
  });
  const duration = kind === 'rad' ? bikeTime(distance, ascent, bikeSpeed(profile)) : hikingTime(distance, ascent, descent);
  return { line, distance, ascent, descent, duration, routed: results.some((r) => r.routed), ways, parts, failed };
}
