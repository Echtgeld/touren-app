export const km = (m: number) => `${(m / 1000).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;

export const meters = (m: number | null) => (m == null ? '–' : `${Math.round(m).toLocaleString('de-DE')} m`);

export const kmh = (ms: number | null) =>
  ms == null ? '–' : `${(ms * 3.6).toLocaleString('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km/h`;

export function duration(seconds: number) {
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')} h` : `${m}:${String(sec).padStart(2, '0')} min`;
}

/** Dauer immer mit Sekunden, zum Vergleichen von Fahrten: „1:02:10 h“, „44:18 min“ */
export function durationExact(seconds: number) {
  const s = Math.floor(seconds);
  return s < 3600 ? duration(s) : `${clock(s)} h`;
}

/** Wie `durationExact`, aber ohne Einheit: „1:02:10“, „0:57“ */
export const timeOnly = (seconds: number) => durationExact(seconds).replace(/ \D+$/, '');

/** Zeitunterschied mit Vorzeichen: „+2:10 min“, „−0:45 min“ */
export function timeDiff(seconds: number) {
  const s = Math.round(seconds);
  return `${s > 0 ? '+' : s < 0 ? '−' : '±'}${durationExact(Math.abs(s))}`;
}

/** Tempounterschied mit Vorzeichen: „+0,4 km/h“ (Eingabe in m/s) */
export function speedDiff(ms: number) {
  const v = Math.round(ms * 36);
  return `${v > 0 ? '+' : v < 0 ? '−' : '±'}${kmh(Math.abs(v) / 36)}`;
}

/** „Mi. 23.12.2026“ */
export const dateLong = (ms: number) =>
  new Date(ms).toLocaleDateString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric' }).replace(',', '');

export const time = (ms: number) => new Date(ms).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });

/** Zahl und Einheit getrennt, für große Anzeigen */
export type Parts = [value: string, unit: string];

const de = (n: number, d = 0) => n.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });

export function distanceParts(m: number): Parts {
  return m < 1000 ? [de(m), 'm'] : [de(m / 1000, m < 100000 ? 2 : 1), 'km'];
}

export const speedParts = (ms: number | null): Parts => (ms == null ? ['–', 'km/h'] : [de(ms * 3.6, 1), 'km/h']);

export const meterParts = (m: number | null): Parts => (m == null ? ['–', 'm'] : [de(m), 'm']);

/** Uhrzeit-artige Dauer: 0:42:07 bzw. 42:07 */
export function clock(seconds: number) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const mm = String(m).padStart(2, '0');
  const ss = String(sec).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Distanz genau (unter 100 km mit zwei Nachkommastellen), für die großen Werte einer Tour */
export const kmExact = (m: number) => distanceParts(m).join(' ');

/** Datum mit Uhrzeit, überall gleich: „Sa., 06.12.2026 · 10:15“ */
export const dateTime = (ms: number) => `${dateLong(ms)} · ${time(ms)}`;
