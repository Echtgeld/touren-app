import * as Location from 'expo-location';

import { IS_WEB } from './platform';
import { haversine } from './geo';
import { getSetting, getStartPlace, listTours, setSetting, setStartPlace, setTourPlace, toursWithoutPlace } from './db';

/** Ortsnamen über Apples Kartendienst ermitteln (sendet Startpunkte und das Zuhause). Abschaltbar unter Einstellungen → Darstellung. */
export const placeNamesEnabled = () => getSetting('placeNames') !== '0';
export const setPlaceNamesEnabled = (on: boolean) => setSetting('placeNames', on ? '1' : '0');

export async function lookupPlace(lat: number, lon: number): Promise<string | null> {
  try {
    if (IS_WEB) return await photonPlace(lat, lon);
    const [r] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lon });
    if (!r) return null;
    const ort = r.city ?? r.district ?? r.subregion ?? r.region;
    return [ort, r.country].filter(Boolean).join(', ') || null;
  } catch {
    return null;
  }
}

/** Im Browser gibt es Apples Dienst nicht, dort antwortet Photon (wie bei der Suche im Planer) */
async function photonPlace(lat: number, lon: number): Promise<string | null> {
  const res = await fetch(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&lang=de`);
  const p = (await res.json()).features?.[0]?.properties;
  return [p?.city ?? p?.town ?? p?.village ?? p?.name ?? p?.county, p?.country].filter(Boolean).join(', ') || null;
}

/** Adresse zu einem Punkt, z. B. fürs Zuhause: „Musterweg 5, 87435 Kempten“ */
export async function lookupAddress(lat: number, lon: number): Promise<string | null> {
  if (!placeNamesEnabled()) return null;
  try {
    if (IS_WEB) {
      const p = (await (await fetch(`https://photon.komoot.io/reverse?lat=${lat}&lon=${lon}&lang=de`)).json()).features?.[0]?.properties;
      return addressText(p?.street ?? p?.name, p?.housenumber, p?.postcode, p?.city);
    }
    const [r] = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lon });
    return r ? addressText(r.street ?? r.name, r.street ? r.streetNumber : null, r.postalCode, r.city) : null;
  } catch {
    return null;
  }
}

function addressText(street?: string | null, nr?: string | null, zip?: string | null, city?: string | null) {
  return [[street, nr], [zip, city]].map((x) => x.filter(Boolean).join(' ')).filter(Boolean).join(', ') || null;
}

/** Ort und Land am Start einer Tour. Sind Ortsnamen ausgeschaltet, auch die schon ermittelten nicht zeigen. */
export const tourPlace = (t: { place: string | null }) => (placeNamesEnabled() ? t.place : null);

/** Auf etwa 100 m gerundet, damit Planungen vom selben Parkplatz nur einmal gefragt werden */
const startKey = ([lon, lat]: readonly number[]) => `${lat.toFixed(3)},${lon.toFixed(3)}`;
const startOf = (line: string): number[] | undefined => (JSON.parse(line) as number[][])[0];

/** Ort am Start einer Planung, wenn er schon bekannt ist */
export function planPlace(line: string): string | null {
  const s = placeNamesEnabled() ? startOf(line) : undefined;
  return s ? getStartPlace(startKey(s)) : null;
}

let runningPlans = false;

/** Fehlende Startorte der Planungen ergänzen: zuerst von einer Tour, die höchstens 1 km daneben beginnt, sonst wie bei den Touren */
export async function fillPlanPlaces(plans: { line: string }[], onUpdate: () => void) {
  if (runningPlans || !placeNamesEnabled()) return;
  const open = new Map(plans.flatMap((p) => {
    const s = startOf(p.line);
    return s && !getStartPlace(startKey(s)) ? [[startKey(s), s] as const] : [];
  }));
  if (!open.size) return;
  runningPlans = true;
  try {
    const tours = listTours().flatMap((t) => (t.place && t.line ? [{ place: t.place, at: startOf(t.line) }] : []));
    let asked = 0;
    for (const [key, s] of open) {
      let place: string | null = null;
      let best = 1000;
      for (const t of tours) {
        const d = t.at ? haversine(t.at[1], t.at[0], s[1], s[0]) : Infinity;
        if (d < best) [best, place] = [d, t.place];
      }
      if (!place) {
        if (asked++) await new Promise((r) => setTimeout(r, 1300));
        place = await lookupPlace(s[1], s[0]);
      }
      if (!place) break; // kein Netz oder Limit erreicht, später weiter
      setStartPlace(key, place);
      onUpdate();
    }
  } finally {
    runningPlans = false;
  }
}

let running = false;

/** Fehlende Ortsnamen nach und nach ergänzen (Apple begrenzt die Anzahl der Anfragen). */
export async function fillMissingPlaces(onUpdate?: () => void) {
  if (running || !placeNamesEnabled()) return;
  running = true;
  try {
    for (const t of toursWithoutPlace().slice(0, 40)) {
      const line = t.line ? (JSON.parse(t.line) as [number, number][]) : [];
      if (!line.length) continue;
      const place = await lookupPlace(line[0][1], line[0][0]);
      if (!place) break; // vermutlich Limit erreicht, später weiter
      setTourPlace(t.id, place);
      onUpdate?.();
      await new Promise((r) => setTimeout(r, 1300));
    }
  } finally {
    running = false;
  }
}

/** Ort und Land zu einer Stelle, z. B. der Mitte einer gespeicherten Karte. Einmal gefunden, bleibt er auch ohne Netz da. */
export async function placeAt(lat: number, lon: number): Promise<string | null> {
  if (!placeNamesEnabled()) return null;
  const key = startKey([lon, lat]);
  const known = getStartPlace(key);
  if (known) return known;
  const place = await lookupPlace(lat, lon);
  if (place) setStartPlace(key, place);
  return place;
}
