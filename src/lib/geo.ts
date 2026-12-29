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
  farthest: number; // m, größte Entfernung vom Startpunkt (Luftlinie)
};

/** Punkt für Profile: d = zurückgelegte Distanz in m, mt = Bewegungszeit bis hierher in s */
export type ProfilePoint = { d: number; ele: number | null; speed: number | null; lat: number; lon: number; t: number; mt: number };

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
const SHORT_DT = 2; // s: so kurz nach der vorigen Ortung wird auf Sprünge geprüft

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
        // Ortung kurz nach der vorigen, die ein paar Meter wegspringt: ergibt sonst Tempo-Spitzen
        // von über 90 km/h. Verglichen mit dem Tempo vom vorigen zum nächsten Punkt.
        const span = (next.t - prev.t) / 1000;
        if (dt > 0 && dt < SHORT_DT && span > 0) {
          const ref = haversine(prev.lat, prev.lon, next.lat, next.lon) / span;
          if (a / dt > 3 * ref + 3) continue;
        }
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

/** Anteil der Zeit zwischen zwei Punkten, der als Bewegung zählt: dt oder 0 */
function movingPart(d: number, dt: number) {
  if (dt <= 0 || d / dt < MOVING_SPEED) return 0;
  // Längere Lücke, in der man aber eindeutig weitergekommen ist (z. B. fehlende GPS-Punkte):
  // zählt als Bewegung, sonst wird die Bewegungszeit viel zu kurz.
  return dt <= MAX_GAP || d / dt <= MAX_GAP_SPEED ? dt : 0;
}

export function computeStats(raw: TrackPoint[], startedAt: number, endedAt?: number | null, kind: SpeedKind = 'fuss'): TourStats {
  const points = usablePoints(raw);
  const eles = smoothElevation(points);
  const { dist, minT, maxT } = SPEED_PARAMS[kind];
  const speeds = smoothSpeeds(points, dist, minT, maxT);
  let distance = 0;
  let movingTime = 0;
  let ascent = 0;
  let descent = 0;
  let maxSpeed = 0;
  let farthest = 0;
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
    farthest = Math.max(farthest, haversine(points[0].lat, points[0].lon, points[i].lat, points[i].lon));
    const a = points[i - 1];
    const b = points[i];
    if (a.seg !== b.seg) continue; // keine Verbindung über eine Pause hinweg
    const d = haversine(a.lat, a.lon, b.lat, b.lon);
    const dt = (b.t - a.t) / 1000;
    distance += d;
    movingTime += movingPart(d, dt);
    const s = speeds[i];
    if (s != null && s < 60) maxSpeed = Math.max(maxSpeed, s);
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
    farthest,
  };
}

/**
 * Ob das Ø-Tempo beim Aufzeichnen schon etwas aussagt. Kurz nach dem Start springt das GPS um einige
 * Meter, das ergibt bei wenigen Sekunden Bewegungszeit ein viel zu hohes Tempo.
 */
export function avgSpeedReady(s: TourStats) {
  return s.distance >= 100 && s.movingTime >= 60 && s.farthest >= 50;
}

/**
 * Geglättetes Tempo, wie bei Komoot. Das Fenster richtet sich nach der Strecke, nicht nach der
 * Punktzahl, und hängt von der Sportart ab:
 * - zu Fuß (Wandern, Laufen): 200 m, 20–120 s. Wandern mit 6–7 km/h ≈ 110 s, Laufen mit 12 km/h 60 s.
 * - Rad (Fahrrad, MTB, Rennrad): 100 m, 10–60 s. 30 km/h ≈ 12 s, Abfahrt mit 60 km/h 10 s.
 * So bleibt der GPS-Fehler im Verhältnis zur Strecke klein, und schnelle Tempowechsel und Spitzen
 * auf dem Rad werden nicht weggebügelt.
 * Abstimmung und Messwerte: docs/besonderheiten.md, Abschnitt „Tempo glätten“.
 */
const STOP_DT = 10; // s ohne Bewegung = Halt, das Tempo-Fenster endet dort

export type SpeedKind = 'fuss' | 'rad';
export const SPEED_PARAMS: Record<SpeedKind, { dist: number; minT: number; maxT: number }> = {
  fuss: { dist: 200, minT: 20, maxT: 120 },
  rad: { dist: 100, minT: 10, maxT: 60 },
};

/** Geglättete Geschwindigkeit je Punkt (m/s). Das Fenster endet an Pausen, Halten und Lücken über MAX_GAP. */
export function smoothSpeeds(
  points: TrackPoint[],
  dist = SPEED_PARAMS.fuss.dist,
  minT = SPEED_PARAMS.fuss.minT,
  maxT = SPEED_PARAMS.fuss.maxT,
): (number | null)[] {
  const n = points.length;
  const out: (number | null)[] = new Array(n).fill(null);
  let start = 0;
  while (start < n) {
    // zusammenhängender Lauf: gleicher Abschnitt, keine Lücke über MAX_GAP und kein Halt.
    // Halt = mindestens STOP_DT ohne Bewegung; diese Zeit zählt wie bei Komoot nicht mit,
    // sonst zieht z. B. das Stehen am Ende der Tour das Tempo der letzten Minuten herunter.
    let end = start;
    while (end + 1 < n && points[end + 1].seg === points[start].seg) {
      const dt = (points[end + 1].t - points[end].t) / 1000;
      if (dt > MAX_GAP) break;
      const d = haversine(points[end].lat, points[end].lon, points[end + 1].lat, points[end + 1].lon);
      if (dt >= STOP_DT && d / dt < MOVING_SPEED) break;
      end++;
    }
    const cum = [0];
    for (let k = start + 1; k <= end; k++) {
      cum.push(cum[cum.length - 1] + haversine(points[k - 1].lat, points[k - 1].lon, points[k].lat, points[k].lon));
    }
    // aufsummierte Strecke zur Zeit t (linear zwischen den Punkten)
    let j = start;
    const at = (t: number) => {
      while (j > start && points[j].t > t) j--;
      while (j < end && points[j + 1].t <= t) j++;
      if (j >= end) return cum[end - start];
      const a = points[j], b = points[j + 1];
      const f = b.t > a.t ? Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t))) : 0;
      return cum[j - start] + (cum[j + 1 - start] - cum[j - start]) * f;
    };
    const t0 = points[start].t, t1 = points[end].t;
    // Fenster [a, b] mit der Länge len (ms) um t, am Rand zur anderen Seite verschoben
    const win = (t: number, len: number): [number, number] => [
      Math.max(t0, Math.min(t - len / 2, t1 - len)),
      Math.min(t1, Math.max(t + len / 2, t0 + len)),
    ];
    const speedIn = ([a, b]: [number, number]) => (b - a >= 1000 ? (at(b) - at(a)) / ((b - a) / 1000) : null);
    for (let i = start; i <= end; i++) {
      const t = points[i].t;
      // Fensterlänge aus dem groben Tempo über maxT: so lang, dass es etwa dist Meter umfasst.
      // (Nicht aus dem Fenster selbst, sonst verkürzt GPS-Zittern das Fenster und treibt das Tempo hoch.)
      const rough = speedIn(win(t, maxT * 1000));
      const len = rough && rough > 0 ? Math.min(maxT, Math.max(minT, dist / rough)) : maxT;
      out[i] = speedIn(win(t, len * 1000));
    }
    start = end + 1;
  }
  return out;
}

/**
 * Höhen- und Geschwindigkeitsprofil über die Distanz. Im Stand (unter MOVING_SPEED) gibt es kein
 * Tempo: Die Kurve beginnt und endet dann nicht bei 0, sondern zeigt wie bei Komoot nur die Bewegung.
 */
export function buildProfile(raw: TrackPoint[], kind: SpeedKind = 'fuss'): ProfilePoint[] {
  const points = usablePoints(raw);
  const eles = smoothElevation(points);
  const { dist, minT, maxT } = SPEED_PARAMS[kind];
  const speeds = smoothSpeeds(points, dist, minT, maxT).map((v) => (v != null && v >= MOVING_SPEED ? v : null));
  const out: ProfilePoint[] = [];
  let d = 0;
  let mt = 0;
  for (let i = 0; i < points.length; i++) {
    if (i > 0 && points[i - 1].seg === points[i].seg) {
      const step = haversine(points[i - 1].lat, points[i - 1].lon, points[i].lat, points[i].lon);
      d += step;
      mt += movingPart(step, (points[i].t - points[i - 1].t) / 1000);
    }
    out.push({ d, ele: eles[i], speed: speeds[i], lat: points[i].lat, lon: points[i].lon, t: points[i].t, mt });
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

/** Farben für Abschnitte ab 5 % Steigung, null = flach. In der Legende steht die Einheit nur beim letzten Wert wie beim Tempo */
export const GRADE_COLORS = [
  { min: 20, color: '#8F1233', label: '>20 %' },
  { min: 15, color: '#C92A2A', label: '15–20' },
  { min: 10, color: '#F76707', label: '10–15' },
  { min: 5, color: '#F2B705', label: '5–10' },
];

export function gradeColors(profile: ProfilePoint[]): (string | null)[] {
  return profile.map((_, i) => {
    const g = gradeAt(profile, i, 60);
    if (g == null) return null;
    const a = Math.abs(g);
    return GRADE_COLORS.find((x) => a >= x.min)?.color ?? null;
  });
}

/** Farben für das Tempo auf der Karte ab der zweiten Stufe: gelb, orange, rot = schnell. Langsam ist grün wie eine flache Steigung */
export const SPEED_COLORS = ['#F2B705', '#F76707', '#C92A2A'];

/** Tempo für die Farben: Mittel über so viele Meter, damit lange Abschnitte statt vieler Farbwechsel entstehen */
const SPEED_WINDOW = 200;

/** Tempo je Punkt (km/h), nach Strecke gewichtet gemittelt über ±die Hälfte von `SPEED_WINDOW` */
function calmSpeeds(profile: ProfilePoint[]): (number | null)[] {
  // Summen bis zu jedem Punkt, damit auch lange Touren schnell gehen
  const way = [0];
  const sum = [0];
  for (let i = 1; i < profile.length; i++) {
    const v = profile[i].speed;
    const len = v == null ? 0 : Math.max(0, profile[i].d - profile[i - 1].d);
    way.push(way[i - 1] + len);
    sum.push(sum[i - 1] + len * (v ?? 0) * 3.6);
  }
  let from = 0;
  let to = 0;
  return profile.map((q, i) => {
    while (profile[from].d < q.d - SPEED_WINDOW / 2) from++;
    to = Math.max(to, i);
    while (to < profile.length - 1 && profile[to + 1].d <= q.d + SPEED_WINDOW / 2) to++;
    const len = way[to] - way[from];
    return len > 0 ? (sum[to] - sum[from]) / len : q.speed == null ? null : q.speed * 3.6;
  });
}

/**
 * Tempo in vier Stufen für die Farben der Route, passend zur Tour: Der Bereich vom langsamsten bis zum schnellsten
 * Zwanzigstel der Strecke wird gleichmäßig geteilt (Ausreißer verschieben die Stufen so nicht), jede Stufe ist mindestens 1 km/h breit.
 * steps = die drei Grenzen in km/h, colors = Farbe je Punkt (null = langsam). null, wenn die Tour kein Tempo hat.
 */
export function speedColors(profile: ProfilePoint[]): { steps: number[]; colors: (string | null)[] } | null {
  if (profile.length < 2) return null;
  const speeds = calmSpeeds(profile);
  const parts: { v: number; len: number }[] = [];
  let total = 0;
  for (let i = 1; i < profile.length; i++) {
    const v = speeds[i];
    const len = profile[i].d - profile[i - 1].d;
    if (v == null || len <= 0) continue;
    parts.push({ v, len });
    total += len;
  }
  if (!parts.length) return null;
  parts.sort((a, b) => a.v - b.v);
  const at = (share: number) => {
    let sum = 0;
    for (const q of parts) if ((sum += q.len) >= total * share) return q.v;
    return parts[parts.length - 1].v;
  };
  const low = at(0.05);
  const high = at(0.95);
  const side = Math.max(1, Math.round((high - low) / 4));
  const mid = Math.max(side + 1, Math.round((low + high) / 2));
  const steps = [mid - side, mid, mid + side];
  // Stufe erst wechseln, wenn die Grenze klar überschritten ist, sonst flackern die Farben dicht an der Grenze
  const slack = side / 10;
  let level = -1;
  const levels = speeds.map((v) => {
    if (v == null) return Math.max(0, level);
    if (level < 0) level = steps.filter((x) => v >= x).length;
    while (level < 3 && v >= steps[level] + slack) level++;
    while (level > 0 && v < steps[level - 1] - slack) level--;
    return level;
  });
  calmLevels(profile, levels, Math.max(SPEED_WINDOW, total / 100));
  return { steps, colors: levels.map((x) => (x ? SPEED_COLORS[x - 1] : null)) };
}

/** Stücke unter `min` Metern bekommen die Stufe des Nachbarn, der ihrer am nächsten ist, das kürzeste zuerst */
function calmLevels(profile: ProfilePoint[], levels: number[], min: number) {
  const runs: { from: number; to: number; level: number; len: number }[] = [];
  levels.forEach((level, i) => {
    const last = runs[runs.length - 1];
    const len = i ? Math.max(0, profile[i].d - profile[i - 1].d) : 0;
    if (last?.level === level) {
      last.to = i;
      last.len += len;
    } else runs.push({ from: i, to: i, level, len });
  });
  while (runs.length > 1) {
    let k = 0;
    for (let i = 1; i < runs.length; i++) if (runs[i].len < runs[k].len) k = i;
    if (runs[k].len >= min) break;
    const [prev, next] = [runs[k - 1], runs[k + 1]];
    const gap = (r?: { level: number }) => (r ? Math.abs(r.level - runs[k].level) : Infinity);
    runs[k].level = gap(prev) < gap(next) || (gap(prev) === gap(next) && prev.len >= next.len) ? prev.level : next.level;
    // Mit gleichen Nachbarn zusammenlegen
    for (const i of [k, k - 1]) {
      if (i < 0 || !runs[i + 1] || runs[i].level !== runs[i + 1].level) continue;
      runs.splice(i, 2, { from: runs[i].from, to: runs[i + 1].to, level: runs[i].level, len: runs[i].len + runs[i + 1].len });
    }
  }
  for (const r of runs) levels.fill(r.level, r.from, r.to + 1);
}

/** Strecke in Stücken gleicher Steigungs- oder Tempofarbe (Eigenschaft „farbe“), flache Stücke in `flat`. An Pausen (gleiche Distanz) bleibt eine Lücke */
export function gradeLines(points: { d: number; lon: number; lat: number }[], grades: (string | null)[], flat: string): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = [];
  let line: number[][] = [];
  let color = flat;
  const close = () => {
    if (line.length > 1) features.push({ type: 'Feature', properties: { farbe: color }, geometry: { type: 'LineString', coordinates: line } });
  };
  points.forEach((q, i) => {
    const at = [q.lon, q.lat];
    const next = grades[i] ?? flat;
    const gap = i > 0 && points[i - 1].d === q.d;
    if (i === 0 || gap || next !== color) {
      if (i > 0 && !gap) line.push(at);
      close();
      line = [];
      color = next;
    }
    line.push(at);
  });
  close();
  return { type: 'FeatureCollection', features };
}

/** Auf- und Abstieg eines Abschnitts (grob, ab 3 m Änderung), z. B. für Zoom-Bereich und Zuschneiden */
export function climbOf(pts: { ele: number | null }[]) {
  let up = 0;
  let down = 0;
  let ref: number | null = null;
  for (const q of pts) {
    if (q.ele == null) continue;
    if (ref == null) ref = q.ele;
    else if (q.ele - ref >= 3) { up += q.ele - ref; ref = q.ele; }
    else if (ref - q.ele >= 3) { down += ref - q.ele; ref = q.ele; }
  }
  return { up: Math.round(up), down: Math.round(down) };
}

/** Auf- und Abstieg im gezoomten Bereich, z. B. „ · ↗ 1.120 m ↘ 40 m“ */
export function climbText(pts: { ele: number | null }[]) {
  const { up, down } = climbOf(pts);
  return up || down ? ` · ↗ ${up.toLocaleString('de-DE')} m ↘ ${down.toLocaleString('de-DE')} m` : '';
}
