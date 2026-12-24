import { getSetting, setSetting } from './db';
import type { Place } from './placeSearch';

/** Zuhause als schnelles Ziel. Steht in der Sicherung und wird zwischen iPhone und PC abgeglichen. */
export type Home = { name: string; lon: number; lat: number };

export function getHome(): Home | null {
  try {
    const v = getSetting('homePlace');
    return v ? (JSON.parse(v) as Home) : null;
  } catch {
    return null;
  }
}

/** null = entfernen. Als leerer Text gespeichert, damit auch das Entfernen beim Abgleich ankommt */
export function setHome(h: Home | null) {
  setSetting('homePlace', h ? JSON.stringify(h) : '');
}

export const homePlace = (h: Home): Place => ({ key: 'zuhause', name: 'Zuhause', detail: h.name, lon: h.lon, lat: h.lat });
