import { getRawPoints, getSetting, getSport, getTour, setMatchedPoints } from './db';
import { haversine, type TrackPoint, usablePoints } from './geo';
import { brouterProfile, type MoveKind } from './routing';

/**
 * Spur an Wege anpassen („Map-Matching“).
 * Die aufgezeichneten Punkte gehen an den kostenlosen Valhalla-Dienst der FOSSGIS
 * (OpenStreetMap Deutschland). Er sucht die Wege, auf denen man am wahrscheinlichsten
 * unterwegs war. Daraus entsteht eine neue Spur, die den Wegen folgt; GPS-Lücken werden
 * entlang der Wege aufgefüllt, Ausreißer fallen weg. Die Original-Punkte bleiben gespeichert.
 */

const URL = 'https://valhalla1.openstreetmap.de/trace_attributes';
const CHUNK = 2500; // Punkte je Anfrage
const MIN_MATCHED = 0.5; // weniger angepasste Punkte → Abschnitt bleibt wie aufgezeichnet

type Matched = { type: 'matched' | 'interpolated' | 'unmatched'; lat: number; lon: number; edge_index?: number; distance_along_edge?: number; distance_from_trace_point?: number };
type Edge = { begin_shape_index: number; end_shape_index: number };
type Response = { shape?: string; edges?: Edge[]; matched_points?: Matched[] };

/** Polyline mit 6 Nachkommastellen (Valhalla) in [lat, lon] */
export function decodePolyline(str: string, precision = 6): [number, number][] {
  const f = 10 ** precision;
  const out: [number, number][] = [];
  let i = 0, lat = 0, lon = 0;
  while (i < str.length) {
    for (const k of [0, 1]) {
      let shift = 0, result = 0, b: number;
      do {
        b = str.charCodeAt(i++) - 63;
        result |= (b & 0x1f) << shift;
        shift += 5;
      } while (b >= 0x20 && i < str.length);
      const d = result & 1 ? ~(result >> 1) : result >> 1;
      if (k === 0) lat += d;
      else lon += d;
    }
    out.push([lat / f, lon / f]);
  }
  return out;
}

function lerp(a: number | null, b: number | null, f: number) {
  if (a == null) return b;
  if (b == null) return a;
  return a + (b - a) * f;
}

async function matchChunk(pts: TrackPoint[], costing: string, signal?: AbortSignal): Promise<TrackPoint[] | null> {
  const body = {
    shape: pts.map((p) => ({ lat: +p.lat.toFixed(6), lon: +p.lon.toFixed(6), time: Math.round(p.t / 1000) })),
    costing,
    shape_match: 'map_snap',
    trace_options: { search_radius: 40, gps_accuracy: 12 },
    filters: {
      attributes: ['shape', 'edge.begin_shape_index', 'edge.end_shape_index', 'matched.point', 'matched.type', 'matched.edge_index', 'matched.distance_along_edge', 'matched.distance_from_trace_point'],
      action: 'include',
    },
  };
  const res = await fetch(URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal });
  if (!res.ok) throw new Error(`Valhalla ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const json = (await res.json()) as Response;
  const mp = json.matched_points;
  if (!json.shape || !json.edges || !mp || mp.length !== pts.length) return null;
  if (mp.filter((m) => m.type !== 'unmatched').length < pts.length * MIN_MATCHED) return null;

  // Weg als Linie mit aufsummierter Länge
  const shape = decodePolyline(json.shape);
  const cum = [0];
  for (let i = 1; i < shape.length; i++) cum.push(cum[i - 1] + haversine(shape[i - 1][0], shape[i - 1][1], shape[i][0], shape[i][1]));
  const posOf = (m: Matched) => {
    const e = m.edge_index != null ? json.edges![m.edge_index] : null;
    if (!e || m.distance_along_edge == null) return null;
    const a = cum[e.begin_shape_index];
    const b = cum[e.end_shape_index];
    return a == null || b == null ? null : a + (b - a) * m.distance_along_edge;
  };

  const out: TrackPoint[] = [];
  let prev: { p: TrackPoint; pos: number } | null = null;
  for (let i = 0; i < pts.length; i++) {
    const raw = pts[i];
    const m = mp[i];
    const pos = m.type !== 'unmatched' ? posOf(m) : null;
    if (pos == null) {
      // Kein Weg in der Nähe (z. B. weglos im Gelände): Punkt bleibt, wie er ist
      out.push(raw);
      prev = null;
      continue;
    }
    const p: TrackPoint = { ...raw, lat: m.lat, lon: m.lon };
    if (prev && pos > prev.pos) {
      const along = pos - prev.pos;
      const straight = haversine(prev.p.lat, prev.p.lon, p.lat, p.lon);
      // Umweg zu groß = Sprung im Weg (Bruchstelle), dann nicht auffüllen
      if (along <= Math.max(straight * 3, straight + 300)) {
        // erster Wegpunkt hinter dem vorigen Punkt (binäre Suche)
        let lo = 0, hi = shape.length;
        while (lo < hi) {
          const mid = (lo + hi) >> 1;
          if (cum[mid] <= prev.pos + 0.5) lo = mid + 1;
          else hi = mid;
        }
        let k = Math.max(1, lo);
        for (; k < shape.length; k++) {
          if (cum[k] >= pos - 0.5) break;
          const f = (cum[k] - prev.pos) / along;
          out.push({
            t: prev.p.t + (p.t - prev.p.t) * f,
            lat: shape[k][0],
            lon: shape[k][1],
            ele: lerp(prev.p.ele, p.ele, f),
            acc: null,
            speed: null,
            seg: raw.seg,
          });
        }
      }
    }
    out.push(p);
    if (!prev || pos >= prev.pos) prev = { p, pos };
  }
  return out;
}

/** Ganze Tour anpassen. Liefert die neue Spur oder null, wenn es nicht geklappt hat. */
export async function matchTrack(raw: TrackPoint[], kind: MoveKind, signal?: AbortSignal): Promise<TrackPoint[] | null> {
  const costing = { fuss: 'pedestrian', lauf: 'pedestrian', rad: 'bicycle', auto: 'auto' }[kind];
  const pts = usablePoints(raw);
  if (pts.length < 5) return null;
  // Je Abschnitt (zwischen Pausen) und in Stücken von höchstens CHUNK Punkten
  const groups: TrackPoint[][] = [];
  for (const p of pts) {
    const g = groups[groups.length - 1];
    if (g && g[0].seg === p.seg && g.length < CHUNK) g.push(p);
    else groups.push([p]);
  }
  const out: TrackPoint[] = [];
  let changed = false;
  for (const g of groups) {
    const m = g.length >= 5 ? await matchChunk(g, costing, signal) : null;
    if (m) changed = true;
    out.push(...(m ?? g));
  }
  return changed ? out : null;
}

/** Gespeicherte Tour anpassen und die Werte neu berechnen. true = angepasst. */
export async function matchTour(tourId: number, signal?: AbortSignal): Promise<boolean> {
  const tour = getTour(tourId);
  if (!tour) return false;
  const sp = getSport(tour.sport);
  const { kind } = brouterProfile(sp?.icon, sp?.name);
  const m = await matchTrack(getRawPoints(tourId), kind, signal);
  if (!m) return false;
  setMatchedPoints(tourId, m);
  return true;
}

/** Nach dem Aufzeichnen automatisch anpassen (Einstellung, Standard an); höchstens 20 s warten */
export async function autoMatchTour(tourId: number) {
  if (getSetting('autoMatch') === '0') return false;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 20_000);
  try {
    return await matchTour(tourId, ctl.signal);
  } catch (e) {
    console.warn('Spur konnte nicht angepasst werden', e);
    return false;
  } finally {
    clearTimeout(timer);
  }
}
