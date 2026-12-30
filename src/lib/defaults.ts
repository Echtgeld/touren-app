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
  /** Gleiche Strecke: so viel Prozent des Wegs müssen übereinstimmen (siehe sameRoute.ts) */
  sameRoute: '95',
  /** So viele Meter neben dem Weg zählt noch als derselbe */
  sameWay: '50',
  /** So viele Meter dürfen Start und Ziel jeweils auseinanderliegen */
  sameEnds: '300',
  /** So viel Prozent darf die Distanz abweichen */
  sameLength: '10',
  /** Gipfel neben einer Tour: so viele Kilometer weit */
  peakRange: '3',
  /** Farben nach Steigung und Tempo: 'an' oder 'aus' (einfarbig), je für den Weg auf der Karte und das Diagramm */
  colorHeightMap: 'an',
  colorHeightChart: 'an',
  colorSpeedMap: 'an',
  colorSpeedChart: 'an',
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

/** Wo Steigung und Tempo farbig sind. Ohne Farbe ist der Weg blau, das Höhenprofil grün und das Tempo-Diagramm orange. */
export const profileColors = () => ({
  heightMap: getDefault('colorHeightMap') === 'an',
  heightChart: getDefault('colorHeightChart') === 'an',
  speedMap: getDefault('colorSpeedMap') === 'an',
  speedChart: getDefault('colorSpeedChart') === 'an',
});

export const STATS_PERIODS = [
  { id: 'Alle', label: 'Alle Touren' },
  { id: 'Jahr', label: 'Jahr' },
  { id: 'Monat', label: 'Monat' },
  { id: 'Woche', label: 'Woche' },
  { id: 'Tag', label: 'Tag' },
];
export const STATS_METRICS = (['Touren', 'Zeit', 'Distanz', 'Aufstieg', 'Gipfel'] as const).map((x) => ({ id: x, label: x }));
export const STATS_MODES = ['Wochen', 'Monate', 'Jahre'].map((x) => ({ id: x, label: x }));
export const SAME_ROUTE = ['70', '80', '85', '90', '95', '98'].map((x) => ({ id: x, label: `mindestens ${x} %` }));
export const SAME_WAY = ['20', '30', '50', '75', '100', '150'].map((x) => ({ id: x, label: `bis ${x} m` }));
export const SAME_ENDS = ['100', '200', '300', '500', '1000'].map((x) => ({ id: x, label: `bis ${Number(x).toLocaleString('de-DE')} m` }));
export const SAME_LENGTH = ['5', '10', '15', '20', '30'].map((x) => ({ id: x, label: `± ${x} %` }));
export const PEAK_RANGES = ['1', '2', '3', '5', '10'].map((x) => ({ id: x, label: `${x} km` }));
export const TOUR_VIEWS = [
  { id: 'liste', label: 'Liste' },
  { id: 'karte', label: 'Kartenansicht' },
];
export const TOUR_MAP_MODES = [
  { id: 'Touren', label: 'Touren (Startpunkte)' },
  { id: 'Heatmap', label: 'Heatmap' },
];
