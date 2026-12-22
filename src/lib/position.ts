import * as Location from 'expo-location';

import { listTours } from './db';
import { IS_WEB } from './platform';
import type { LngLat } from './routing';

const FALLBACK: LngLat = [10.3, 47.55];

/** Aktueller Standort: zuerst der zuletzt bekannte, sonst kurz neu bestimmen (höchstens 5 s) */
export async function currentPosition(): Promise<LngLat | null> {
  try {
    let perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted && perm.canAskAgain) perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return null;
    const last = await Location.getLastKnownPositionAsync({ maxAge: 10 * 60_000 });
    if (last) return [last.coords.longitude, last.coords.latitude];
    const now = await Promise.race([
      Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
      new Promise<null>((r) => setTimeout(() => r(null), 5000)),
    ]);
    return now ? [now.coords.longitude, now.coords.latitude] : null;
  } catch {
    return null;
  }
}

/** Kartenmitte zum Start: Standort (me), sonst Start der letzten Tour. Am PC nicht auf die Standortfrage des Browsers warten. */
export async function startCenter(me: Promise<LngLat | null>): Promise<LngLat> {
  const pos = await (IS_WEB ? Promise.race([me, new Promise<null>((r) => setTimeout(() => r(null), 2500))]) : me);
  if (pos) return pos;
  const line = listTours()[0]?.line;
  return (line ? (JSON.parse(line)[0] as LngLat) : null) ?? FALLBACK;
}
