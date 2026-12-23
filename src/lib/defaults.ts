import { getSetting, setSetting } from './db';

/**
 * Voreinstellungen: womit eine Seite startet. Alles in den Einstellungen unter „Voreinstellungen“ änderbar.
 * Was man auf einer Seite umstellt, gilt nur bis zum nächsten Ändern der Voreinstellung.
 */
export const DEFAULTS = {
  /** Statistik: 'zuletzt' = zuletzt gewählte Sportart */
  statsSport: 'zuletzt',
  statsPeriod: 'Jahr',
  statsMetric: 'Zeit',
  statsMode: 'Monate',
  /** Persönliche Rekorde: eigene Sportart-Auswahl */
  recordSport: 'alle',
  /** Touren */
  toursView: 'liste',
  toursMapMode: 'Touren',
  /** Aufzeichnen: 'zuletzt' = zuletzt benutzte Sportart, sonst eine feste */
  recordStartSport: 'zuletzt',
  /** Planen */
  planFollow: 'an',
  planSport: 'zuletzt',
  /** Zeit beim Planen: 'durchschnitt', 'persoenlich' oder 'beide' (siehe planTime.ts) */
  planTime: 'persoenlich',
} as const;

export type DefaultKey = keyof typeof DEFAULTS;

let version = 0;

export function getDefault(key: DefaultKey): string {
  return getSetting(`def:${key}`) || DEFAULTS[key];
}

export function setDefault(key: DefaultKey, value: string) {
  setSetting(`def:${key}`, value);
  version++;
}

/** Zählt bei jeder Änderung hoch. Seiten übernehmen neue Voreinstellungen, wenn sich die Zahl geändert hat. */
export function defaultsVersion() {
  return version;
}

export const STATS_PERIODS = [
  { id: 'Alle', label: 'Alle Touren' },
  { id: 'Jahr', label: 'Jahr' },
  { id: 'Monat', label: 'Monat' },
  { id: 'Woche', label: 'Woche' },
  { id: 'Tag', label: 'Tag' },
];
export const STATS_METRICS = (['Touren', 'Zeit', 'Distanz', 'Aufstieg', 'Gipfel'] as const).map((x) => ({ id: x, label: x }));
export const STATS_MODES = ['Wochen', 'Monate', 'Jahre'].map((x) => ({ id: x, label: x }));
export const TOUR_VIEWS = [
  { id: 'liste', label: 'Liste' },
  { id: 'karte', label: 'Kartenansicht' },
];
export const TOUR_MAP_MODES = [
  { id: 'Touren', label: 'Touren (Startpunkte)' },
  { id: 'Heatmap', label: 'Heatmap' },
];
