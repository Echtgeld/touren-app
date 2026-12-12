export type TrackPoint = {
  t: number; // Zeitstempel in ms
  lat: number;
  lon: number;
  ele: number | null; // Höhe in m
  acc: number | null; // horizontale Genauigkeit in m
  speed: number | null; // GPS-Geschwindigkeit in m/s
  seg: number; // Abschnitt (neu nach jeder Pause)
};

export type TourStats = {
  distance: number; // m
  totalTime: number; // s, Start bis jetzt/Ende
  movingTime: number; // s
  ascent: number; // m
  descent: number; // m
  minEle: number | null;
  maxEle: number | null;
  currentEle: number | null;
  avgSpeed: number; // m/s, bezogen auf Bewegungszeit
  maxSpeed: number; // m/s
  currentSpeed: number | null; // m/s
};

/** Punkt für Profile: x = zurückgelegte Distanz in m */
export type ProfilePoint = { d: number; ele: number | null; speed: number | null; lat: number; lon: number; t: number };

const R = 6371000;
const MAX_ACCURACY = 35; // ungenauere Punkte ignorieren (m)
const MOVING_SPEED = 0.6; // ab hier gilt man als "in Bewegung" (m/s ≈ 2 km/h)
const MAX_GAP = 60; // längere Lücken zählen nicht als Bewegung (s)
const MAX_GAP_SPEED = 15; // schneller über eine Lücke = GPS-Sprung, nicht zählen (m/s)
const ELE_THRESHOLD = 4; // Höhenänderung ab der gezählt wird (m), filtert GPS-Rauschen

export function haversine(aLat: number, aLon: number, bLat: number, bLon: number) {
  const toRad = (x: number) => (x * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLon = toRad(bLon - aLon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const MAX_SPEED = 45; // schneller als ~160 km/h zum vorigen Punkt = GPS-Sprung (m/s)

/**
 * GPS-Ausreißer entfernen: einzelne Punkte, die weit wegspringen und gleich wieder
 * zurückkommen (Zickzack in der Stadt), und Sprünge mit unmöglichem Tempo.
 */
export function removeSpikes(points: TrackPoint[]): TrackPoint[] {
  const out: TrackPoint[] = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const prev = out[out.length - 1];
    if (prev && prev.seg === p.seg) {
      const a = haversine(prev.lat, prev.lon, p.lat, p.lon);
      const dt = (p.t - prev.t) / 1000;
      if (dt > 0 && a > 50 && a / dt > MAX_SPEED) continue;
      const next = points[i + 1];
      if (next && next.seg === p.seg) {
        const b = haversine(p.lat, p.lon, next.lat, next.lon);
        const c = haversine(prev.lat, prev.lon, next.lat, next.lon);
        // hin und gleich wieder zurück: Spitze
        if (a > 20 && b > 20 && c < 0.4 * Math.min(a, b)) continue;
      }
    }
    out.push(p);
  }
  return out;
}

const STILL_WINDOW = 60; // s: so lange innerhalb von STILL_IN = Stillstand
const STILL_IN = 12; // m
const STILL_OUT = 25; // m: erst so weit weg vom Standpunkt geht es weiter

/**
 * Stillstand-Zittern entfernen: Steht man, wandern die GPS-Punkte um einige Meter hin und her
 * und summieren sich zu Distanz auf (bei einer Stunde Pause leicht 800 m). Bleibt man 60 s
 * innerhalb von 12 m, zählen weitere Punkte erst wieder, wenn man sich 25 m vom Standpunkt entfernt hat.
 */
export function removeStationary(points: TrackPoint[]): TrackPoint[] {
  const out: TrackPoint[] = [];
  let anchor: TrackPoint | null = null;
  for (const p of points) {
    if (anchor && anchor.seg === p.seg) {
      if (haversine(anchor.lat, anchor.lon, p.lat, p.lon) < STILL_OUT) continue;
      anchor = null;
      out.push(p);
      continue;
    }
    anchor = null;
    out.push(p);
    // Punkt von vor etwa STILL_WINDOW Sekunden (gleicher Abschnitt)
    let j = out.length - 1;
    while (j > 0 && out[j - 1].seg === p.seg && p.t - out[j - 1].t <= STILL_WINDOW * 1000) j--;
    if (j > 0 && out[j - 1].seg === p.seg) j--;
    const span = (p.t - out[j].t) / 1000;
    if (span < STILL_WINDOW || span > STILL_WINDOW * 3) continue;
    let still = true;
    for (let k = j; k < out.length - 1 && still; k++) {
      if (haversine(out[k].lat, out[k].lon, p.lat, p.lon) >= STILL_IN) still = false;
    }
    if (still) anchor = p;
  }
  return out;
}

export function usablePoints(points: TrackPoint[]) {
  return removeStationary(removeSpikes(points.filter((p) => p.acc == null || p.acc <= MAX_ACCURACY)));
}

function smoothElevation(points: TrackPoint[], window = 5): (number | null)[] {
  return points.map((_, i) => {
    let sum = 0;
    let n = 0;
    for (let j = Math.max(0, i - window); j <= Math.min(points.length - 1, i + window); j++) {
      const e = points[j].ele;
      if (e != null && points[j].seg === points[i].seg) {
        sum += e;
        n++;
      }
    }
    return n ? sum / n : null;
  });
}

export function computeStats(raw: TrackPoint[], startedAt: number, endedAt?: number | null): TourStats {
  const points = usablePoints(raw);
  const eles = smoothElevation(points);
  let distance = 0;
  let movingTime = 0;
  let ascent = 0;
  let descent = 0;
  let maxSpeed = 0;
  let minEle: number | null = null;
  let maxEle: number | null = null;
  let refEle: number | null = null;

  for (let i = 0; i < points.length; i++) {
    const e = eles[i];
    if (e != null) {
      minEle = minEle == null ? e : Math.min(minEle, e);
      maxEle = maxEle == null ? e : Math.max(maxEle, e);
      if (refEle == null) refEle = e;
      else if (e - refEle >= ELE_THRESHOLD) {
        ascent += e - refEle;
        refEle = e;
      } else if (refEle - e >= ELE_THRESHOLD) {
        descent += refEle - e;
        refEle = e;
      }
    }
    if (i === 0) continue;
    const a = points[i - 1];
    const b = points[i];
    if (a.seg !== b.seg) continue; // keine Verbindung über eine Pause hinweg
    const d = haversine(a.lat, a.lon, b.lat, b.lon);
    const dt = (b.t - a.t) / 1000;
    distance += d;
    if (dt > 0 && dt <= MAX_GAP && d / dt >= MOVING_SPEED) movingTime += dt;
    // Längere Lücke, in der man aber eindeutig weitergekommen ist (z. B. fehlende GPS-Punkte):
    // zählt als Bewegung, sonst wird die Bewegungszeit viel zu kurz.
    else if (dt > MAX_GAP && d / dt >= MOVING_SPEED && d / dt <= MAX_GAP_SPEED) movingTime += dt;
    const s = b.speed != null && b.speed >= 0 ? b.speed : dt > 0 ? d / dt : 0;
    if (s < 60) maxSpeed = Math.max(maxSpeed, s);
  }

  const last = points[points.length - 1];
  const end = endedAt ?? Date.now();
  return {
    distance,
    totalTime: Math.max(0, (end - startedAt) / 1000),
    movingTime,
    ascent,
    descent,
    minEle,
    maxEle,
    currentEle: last ? (eles[eles.length - 1] ?? last.ele) : null,
    avgSpeed: movingTime > 0 ? distance / movingTime : 0,
    maxSpeed,
    currentSpeed: last?.speed != null && last.speed >= 0 ? last.speed : null,
  };
}

/** Höhen- und Geschwindigkeitsprofil über die Distanz */
export function buildProfile(raw: TrackPoint[]): ProfilePoint[] {
  const points = usablePoints(raw);
  const eles = smoothElevation(points);
  const out: ProfilePoint[] = [];
  let d = 0;
  for (let i = 0; i < points.length; i++) {
    let speed: number | null = null;
    if (i > 0 && points[i - 1].seg === points[i].seg) {
      const step = haversine(points[i - 1].lat, points[i - 1].lon, points[i].lat, points[i].lon);
      d += step;
      // Geschwindigkeit über ein Fenster von ±3 Punkten glätten
      const a = points[Math.max(0, i - 3)];
      const b = points[Math.min(points.length - 1, i + 3)];
      const dt = (b.t - a.t) / 1000;
      if (a.seg === b.seg && dt > 0) {
        let dist = 0;
        for (let j = Math.max(1, i - 2); j <= Math.min(points.length - 1, i + 3); j++) {
          dist += haversine(points[j - 1].lat, points[j - 1].lon, points[j].lat, points[j].lon);
        }
        speed = dist / dt;
      }
    }
    out.push({ d, ele: eles[i], speed, lat: points[i].lat, lon: points[i].lon, t: points[i].t });
  }
  return out;
}

export function toLineString(raw: TrackPoint[]): GeoJSON.Feature<GeoJSON.MultiLineString> {
  const segs = new Map<number, [number, number][]>();
  for (const p of usablePoints(raw)) {
    if (!segs.has(p.seg)) segs.set(p.seg, []);
    segs.get(p.seg)!.push([p.lon, p.lat]);
  }
  return {
    type: 'Feature',
    properties: {},
    geometry: { type: 'MultiLineString', coordinates: [...segs.values()].filter((c) => c.length > 1) },
  };
}

export function bounds(raw: TrackPoint[]): [number, number, number, number] | null {
  const pts = usablePoints(raw);
  if (!pts.length) return null;
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const p of pts) {
    w = Math.min(w, p.lon); e = Math.max(e, p.lon);
    s = Math.min(s, p.lat); n = Math.max(n, p.lat);
  }
  return [w, s, e, n];
}

/** Gleichmäßig ausgedünnte Route [[lon, lat], ...] mit höchstens maxPoints Punkten */
export function simplifyLine(raw: TrackPoint[], maxPoints = 300): [number, number][] {
  const pts = usablePoints(raw);
  if (pts.length <= maxPoints) return pts.map((p) => [round(p.lon), round(p.lat)]);
  const step = (pts.length - 1) / (maxPoints - 1);
  const out: [number, number][] = [];
  for (let i = 0; i < maxPoints; i++) {
    const p = pts[Math.round(i * step)];
    out.push([round(p.lon), round(p.lat)]);
  }
  return out;
}

const round = (x: number) => Math.round(x * 1e5) / 1e5;

/** Steigung in % rund um Punkt i (über ca. ±40 m gemittelt) */
export function gradeAt(profile: ProfilePoint[], i: number, half = 40): number | null {
  const p = profile[i];
  if (!p || p.ele == null) return null;
  let a = i;
  let b = i;
  while (a > 0 && p.d - profile[a - 1].d <= half) a--;
  while (b < profile.length - 1 && profile[b + 1].d - p.d <= half) b++;
  const ea = profile[a].ele;
  const eb = profile[b].ele;
  const dist = profile[b].d - profile[a].d;
  if (ea == null || eb == null || dist < Math.min(10, half / 2)) return null;
  return ((eb - ea) / dist) * 100;
}

/** Farben für steile Abschnitte (wie bei Komoot), null = flach */
export const GRADE_COLORS = [
  { min: 18, color: '#C92A2A', label: '>18 %' },
  { min: 12, color: '#F76707', label: '12–18 %' },
  { min: 8, color: '#F2B705', label: '8–12 %' },
];

export function gradeColors(profile: ProfilePoint[]): (string | null)[] {
  return profile.map((_, i) => {
    const g = gradeAt(profile, i, 60);
    if (g == null) return null;
    const a = Math.abs(g);
    return GRADE_COLORS.find((x) => a >= x.min)?.color ?? null;
  });
}
