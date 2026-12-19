import { getDem, getPoints, getTour, setDem } from './db';
import { haversine, usablePoints } from './geo';

/**
 * Höhen aus dem Geländemodell, wie bei Komoot. Die GPS-Höhe des iPhones schwankt um 10–20 m und
 * hat je nach Empfang Sprünge; Komoot ersetzt sie deshalb durch die Höhe des Geländes an der Stelle.
 * Wir fragen dafür den Valhalla-Dienst der FOSSGIS (OpenStreetMap Deutschland) ab, der auch die
 * Spur an die Wege anpasst. Ohne Netz bleibt die GPS-Höhe (auf Meereshöhe umgerechnet).
 */
const URL = 'https://valhalla1.openstreetmap.de/height';
const STEP = 20; // m: Abstand der Stützstellen entlang der Spur
const CHUNK = 500; // Stützstellen je Anfrage
const NO_DATA = -32768; // Valhalla: keine Höhe an dieser Stelle

type HeightResponse = { height?: (number | null)[] };

async function heights(pts: { lat: number; lon: number }[], signal?: AbortSignal): Promise<(number | null)[]> {
  const res = await fetch(URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ range: false, height_precision: 1, shape: pts.map((p) => ({ lat: p.lat, lon: p.lon })) }),
    signal,
  });
  if (!res.ok) throw new Error(`Valhalla ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const json = (await res.json()) as HeightResponse;
  if (!json.height || json.height.length !== pts.length) throw new Error('Valhalla: keine Höhen');
  return json.height.map((h) => (h == null || h <= NO_DATA + 1 ? null : h));
}

/** Höhen für die Tour abfragen und speichern. true = Geländehöhen verwendet. */
export async function loadDem(tourId: number, signal?: AbortSignal): Promise<boolean> {
  const pts = usablePoints(getPoints(tourId));
  if (pts.length < 2) return false;
  // Stützstellen alle STEP Meter, dazu Anfang und Ende
  const samples = [pts[0]];
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    acc += haversine(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon);
    if (acc >= STEP || i === pts.length - 1) {
      samples.push(pts[i]);
      acc = 0;
    }
  }
  const out: [number, number][] = [];
  let missing = 0;
  for (let i = 0; i < samples.length; i += CHUNK) {
    const part = samples.slice(i, i + CHUNK);
    const h = await heights(part, signal);
    part.forEach((p, k) => {
      const v = h[k];
      if (v == null) missing++;
      else out.push([p.t, Math.round(v * 10) / 10]);
    });
  }
  // Fehlen zu viele Höhen (z. B. außerhalb des Geländemodells), lieber bei der GPS-Höhe bleiben
  if (missing > samples.length * 0.1) {
    setDem(tourId, []);
    return false;
  }
  setDem(tourId, out);
  return true;
}

/** Nach dem Aufzeichnen oder beim Öffnen einer älteren Tour: einmal versuchen, höchstens 15 s */
export async function autoDem(tourId: number): Promise<boolean> {
  const tour = getTour(tourId);
  // nur in der App aufgezeichnete Touren; importierte GPX-Dateien (z. B. von Komoot) haben schon gute Höhen
  if (!tour || tour.source != null || !tour.ended_at || getDem(tourId) != null) return false;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 15_000);
  try {
    return await loadDem(tourId, ctl.signal);
  } catch (e) {
    console.warn('Geländehöhen nicht verfügbar', e);
    return false; // ohne Netz: beim nächsten Öffnen noch einmal
  } finally {
    clearTimeout(timer);
  }
}
