import { haversine, type SpeedKind } from './geo';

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

/** Fortbewegung: bestimmt Wege, Durchschnittstempo und die Glättung des Tempos. „auto“ gilt für die Sportart „Fahrt“ (Bus, Auto). */
export type MoveKind = 'fuss' | 'lauf' | 'rad' | 'auto';
/** Glättung und Auswertung unterscheiden nur zwischen zu Fuß und schneller */
export const speedKind = (kind: MoveKind): SpeedKind => (kind === 'fuss' || kind === 'lauf' ? 'fuss' : 'rad');

/** BRouter-Profil je Sportart (Symbol der Sportart aus den Einstellungen) */
export function brouterProfile(sportIcon: string | undefined, sportName?: string): { profile: string; kind: MoveKind } {
  // Rennrad: eigenes Profil, bevorzugt Asphalt
  if (sportIcon === 'road' || /renn|road/i.test(sportName ?? '')) return { profile: 'fastbike', kind: 'rad' };
  switch (sportIcon) {
    case 'bike':
    case 'mtb':
      return { profile: 'trekking', kind: 'rad' };
    case 'car':
      return { profile: 'car-fast', kind: 'auto' };
    case 'run':
      return { profile: 'hiking-mountain', kind: 'lauf' };
    default:
      return { profile: 'hiking-mountain', kind: 'fuss' };
  }
}

/** Durchschnittstempo in der Ebene (km/h) beim Wandern (DIN 33466), beim Laufen und mit Bus oder Auto */
export const WALK_KMH = 4;
export const RUN_KMH = 9;
const CAR_KMH = 60;

/** Durchschnittszeit in Sekunden. Beim Laufen wie beim Wandern, nur um so viel schneller wie in der Ebene. */
export function averageTime(kind: MoveKind, distance: number, ascent: number, descent: number, profile = '') {
  if (kind === 'auto') return (distance / 1000 / CAR_KMH) * 3600;
  if (kind === 'rad') return bikeTime(distance, ascent, bikeSpeed(profile));
  return hikingTime(distance, ascent, descent) * (kind === 'lauf' ? WALK_KMH / RUN_KMH : 1);
}

/** Gehzeit nach DIN 33466: 4 km/h, 300 Hm/h bergauf, 500 Hm/h bergab */
function hikingTime(distance: number, ascent: number, descent: number) {
  const h = distance / 1000 / WALK_KMH;
  const v = ascent / 300 + descent / 500;
  return (Math.max(h, v) + Math.min(h, v) / 2) * 3600;
}

/** Durchschnittstempo in der Ebene (km/h) je BRouter-Profil */
export const bikeSpeed = (profile: string) => (profile === 'fastbike' ? 25 : 15);

/** Fahrzeit grob: 15 km/h (Rennrad 25 km/h) plus 10 Minuten je 100 Hm */
function bikeTime(distance: number, ascent: number, kmh = 15) {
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

/** Länge einer Linie in Metern */
export function lengthOf(line: RoutePoint[]) {
  let d = 0;
  for (let i = 1; i < line.length; i++) d += haversine(line[i - 1][1], line[i - 1][0], line[i][1], line[i][0]);
  return d;
}

export function straightRoute(points: LngLat[], kind: MoveKind): RouteResult {
  const line: RoutePoint[] = points.map((p) => [p[0], p[1]]);
  const distance = lengthOf(line);
  return { line, distance, ascent: 0, descent: 0, duration: averageTime(kind, distance, 0, 0), routed: false };
}

/** Antworten von BRouter je Punktfolge. So fragt die Planung jeden Abschnitt nur einmal ab. */
const knownRoutes = new Map<string, RouteResult>();
/** Verlauf je Abschnitt aus Antworten mit mehreren Punkten, nur zum Zeichnen, bis die neue Route da ist */
const knownShapes = new Map<string, RoutePoint[]>();
/** Laufende Anfragen: Wer dasselbe braucht, wartet mit. Erst wenn niemand mehr wartet, wird abgebrochen. */
const running = new Map<string, { promise: Promise<RouteResult>; ctrl: AbortController; waiting: number }>();

/** Nach dieser Zeit gilt die Anfrage als gescheitert */
const TIMEOUT = 40_000;
/** So lange läuft eine Anfrage ohne Abnehmer weiter, z. B. bis die Markierung ein Punkt der Tour ist */
const GRACE = 1500;

function remember<T>(map: Map<string, T>, key: string, value: T, max: number) {
  map.delete(key);
  map.set(key, value);
  if (map.size > max) map.delete(map.keys().next().value!);
}

const routeKey = (points: LngLat[], profile: string, kind: string, alternative = 0) =>
  `${kind} ${profile} ${alternative} ${points.map((p) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`).join('|')}`;

/** Antwort auch unter Punkten merken, die genau auf dem gefundenen Weg liegen. Das spart eine zweite Anfrage. */
export const knowRoute = (points: LngLat[], route: RouteResult, profile: string, kind: MoveKind) => {
  remember(knownRoutes, routeKey(points, profile, kind), route, 200);
  rememberShapes(points, route.line, profile, kind);
};

/** alternative: 0 = beste Route, 1 bis 3 = andere Wege zum selben Ziel */
export async function brouterRoute(points: LngLat[], profile: string, kind: MoveKind, signal?: AbortSignal, alternative = 0): Promise<RouteResult> {
  const key = routeKey(points, profile, kind, alternative);
  const known = knownRoutes.get(key);
  if (known) return known;
  if (signal?.aborted) throw new Error('Abgebrochen');
  let job = running.get(key);
  if (!job) {
    const ctrl = new AbortController();
    const limit = setTimeout(() => ctrl.abort(), TIMEOUT);
    const promise = askBrouter(points, profile, kind, alternative, ctrl.signal)
      .then((r) => {
        remember(knownRoutes, key, r, 200);
        if (points.length > 2 && alternative === 0) rememberShapes(points, r.line, profile, kind);
        return r;
      })
      .finally(() => {
        clearTimeout(limit);
        running.delete(key);
      });
    job = { promise, ctrl, waiting: 0 };
    running.set(key, job);
  }
  const mine = job;
  mine.waiting++;
  return new Promise<RouteResult>((resolve, reject) => {
    let left = false;
    const leave = () => {
      if (left) return;
      left = true;
      mine.waiting--;
      signal?.removeEventListener('abort', onAbort);
    };
    const onAbort = () => {
      leave();
      reject(new Error('Abgebrochen'));
      setTimeout(() => {
        if (mine.waiting === 0) mine.ctrl.abort();
      }, GRACE);
    };
    signal?.addEventListener('abort', onAbort);
    mine.promise.then(
      (r) => { leave(); resolve(r); },
      (e) => { leave(); reject(e); },
    );
  });
}

async function askBrouter(points: LngLat[], profile: string, kind: MoveKind, alternative: number, signal: AbortSignal): Promise<RouteResult> {
  const lonlats = points.map((p) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`).join('|');
  const url = `https://brouter.de/brouter?lonlats=${encodeURIComponent(lonlats)}&profile=${profile}&alternativeidx=${alternative}&format=geojson`;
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
  const duration = averageTime(kind, distance, ascent, down, profile);
  return { line, distance, ascent, descent: down, duration, routed: true, ways };
}

/**
 * Linie an den Wegpunkten teilen und den Verlauf je Abschnitt merken, auch bei einer gespeicherten Planung.
 * Gesucht sind die Stellen auf der Linie, die der Reihe nach zusammen am nächsten an den Punkten liegen.
 */
export function rememberShapes(points: LngLat[], line: RoutePoint[], profile: string, kind: MoveKind) {
  const n = points.length;
  const m = line.length;
  if (n < 2 || m < 2) return;
  // best[j]: kleinste Summe, wenn der aktuelle Punkt an einer Stelle bis j liegt; from[i][j] = diese Stelle
  let best = new Float64Array(m);
  const from: Int32Array[] = [];
  for (let i = 1; i < n - 1; i++) {
    const next = new Float64Array(m);
    const at = new Int32Array(m);
    for (let j = 0; j < m; j++) {
      const cost = best[j] + haversine(points[i][1], points[i][0], line[j][1], line[j][0]);
      if (j === 0 || cost < next[j - 1]) {
        next[j] = cost;
        at[j] = j;
      } else {
        next[j] = next[j - 1];
        at[j] = at[j - 1];
      }
    }
    best = next;
    from.push(at);
  }
  let end = m - 1;
  for (let i = n - 1; i > 0; i--) {
    const start = i > 1 ? from[i - 2][end] : 0;
    if (end > start) remember(knownShapes, routeKey([points[i - 1], points[i]], profile, kind), line.slice(start, end + 1), 400);
    end = start;
  }
}

/** Route aus einer fertigen Linie (GPX-Datei oder gefahrene Tour) */
export function routeFromLine(line: RoutePoint[], kind: MoveKind): RouteResult {
  const distance = lengthOf(line);
  const { up, down } = climb(line);
  const hasEle = line.some((p) => p[2] != null);
  return {
    line,
    distance,
    ascent: up,
    descent: down,
    duration: averageTime(kind, distance, up, down),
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

/** Stück der Tour: gerade, schon bekannt (known) oder noch bei BRouter abzufragen */
type Piece = { points: LngLat[]; routed: boolean; known?: RouteResult };

/** straight[i] = Abschnitt von Punkt i-1 zu Punkt i als gerade Linie. Benachbarte unbekannte Abschnitte bleiben zusammen. */
function piecesOf(points: LngLat[], straight: boolean[], profile: string, kind: MoveKind): Piece[] {
  const out: Piece[] = [];
  let i = 0;
  while (i < points.length - 1) {
    let end = i + 1;
    while (end < points.length - 1 && !!straight[end + 1] === !!straight[i + 1]) end++;
    if (straight[i + 1]) {
      const pts = points.slice(i, end + 1);
      out.push({ points: pts, routed: false, known: straightRoute(pts, kind) });
      i = end;
      continue;
    }
    // möglichst langes bekanntes Stück ab hier
    let known: RouteResult | undefined;
    let j = end;
    for (; j > i; j--) if ((known = knownRoutes.get(routeKey(points.slice(i, j + 1), profile, kind)))) break;
    if (known) {
      out.push({ points: points.slice(i, j + 1), routed: true, known });
      i = j;
      continue;
    }
    const last = out[out.length - 1];
    if (last?.routed && !last.known) last.points.push(points[i + 1]);
    else out.push({ points: [points[i], points[i + 1]], routed: true });
    i++;
  }
  return out;
}

function joinRoutes(results: RouteResult[], profile: string, kind: MoveKind, failed: boolean): RouteResult & { failed: boolean } {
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
  const duration = averageTime(kind, distance, ascent, descent, profile);
  return { line, distance, ascent, descent, duration, routed: results.some((r) => r.routed), ways, parts, failed };
}

/** Route ohne Anfrage, wenn alle Abschnitte schon bekannt sind, sonst null */
export function knownRoute(points: LngLat[], straight: boolean[], profile: string, kind: MoveKind) {
  const pieces = piecesOf(points, straight, profile, kind);
  return pieces.every((p) => p.known) ? joinRoutes(pieces.map((p) => p.known!), profile, kind, false) : null;
}

/** Was sich sofort zeichnen lässt, bis die Route da ist: bekannte Stücke und für die übrigen Abschnitte (open) gerade Linien */
export type RouteDraft = { parts: RoutePart[]; open: LngLat[][] };

export function draftRoute(points: LngLat[], straight: boolean[], profile: string, kind: MoveKind): RouteDraft {
  const parts: RoutePart[] = [];
  const open: LngLat[][] = [];
  for (const p of piecesOf(points, straight, profile, kind)) {
    if (p.known) {
      parts.push({ line: p.known.line, routed: p.routed });
      continue;
    }
    for (let i = 1; i < p.points.length; i++) {
      const pair = [p.points[i - 1], p.points[i]];
      const shape = knownShapes.get(routeKey(pair, profile, kind));
      if (shape) parts.push({ line: shape, routed: true });
      else open.push(pair);
    }
  }
  return { parts, open };
}

/**
 * Route mit gemischten Abschnitten: straight[i] = Abschnitt von Punkt i-1 zu Punkt i als gerade Linie
 * (wie „Off-Grid“ bei Komoot). BRouter wird nur nach Abschnitten gefragt, die noch nicht bekannt sind.
 * Klappt BRouter nicht, wird der Abschnitt gerade gezeichnet und `failed` gesetzt.
 */
export async function mixedRoute(
  points: LngLat[],
  straight: boolean[],
  profile: string,
  kind: MoveKind,
  signal?: AbortSignal,
): Promise<RouteResult & { failed: boolean }> {
  let failed = false;
  const results = await Promise.all(
    piecesOf(points, straight, profile, kind).map(async (p) => {
      if (p.known) return p.known;
      try {
        return await brouterRoute(p.points, profile, kind, signal);
      } catch (e) {
        if (signal?.aborted) throw e;
        failed = true;
        return straightRoute(p.points, kind);
      }
    }),
  );
  return joinRoutes(results, profile, kind, failed);
}
