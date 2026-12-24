import * as Location from 'expo-location';

import { IS_WEB } from './platform';
import { getSetting, setSetting, setTourPlace, toursWithoutPlace } from './db';

/** Ortsnamen über Apples Kartendienst ermitteln (sendet nur den Startpunkt). Abschaltbar im Profil. */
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
