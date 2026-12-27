// Zusatzfunktionen während der Aufzeichnung, die auch bei gesperrtem iPhone laufen:
// Sprachansage alle x km, Meldung am Gipfel, Hinweis bei langem Stillstand, Warnung bei niedrigem Akku.
// Alles hier muss sehr sparsam rechnen, sonst beendet iOS die App im Hintergrund.
import * as Battery from 'expo-battery';
import * as Notifications from 'expo-notifications';
import * as Speech from 'expo-speech';

import { getSetting, setSetting } from './db';
import { haversine } from './geo';
import { navOnLocation, resetNav } from './guideNav';
import { findPeaks } from './peaks';

type Loc = { lat: number; lon: number; acc: number | null; t: number };

type Extra = {
  lat: number | null;
  lon: number | null;
  dist: number; // m seit Start
  nextAnnounce: number; // m
  lastMove: number; // ms
  lastResched: number; // ms
  lastBattery: number; // ms
  warned: number[]; // bereits gewarnte Akkustände
  last: Loc | null; // letzter GPS-Punkt, für die Strecke bis zum nächsten Paket
  peaks: number[]; // bereits gemeldete Gipfel
};

const KEY = 'recExtra';
const STILL_ID = 'touren-stillstand';
const STILL_MINUTES = 15;

/* ---------- Einstellungen ---------- */

export type Settings = {
  /** Hauptschalter für alles, was gesprochen wird */
  voice: boolean;
  /** Hauptschalter für alles, was als Mitteilung im Display erscheint */
  hints: boolean;
  announceKm: 0 | 1 | 5;
  powerSave: boolean;
  stillReminder: boolean;
  batteryWarn: boolean;
  /** Mitteilung, wenn ein Gipfel erreicht ist */
  peakAlert: boolean;
  /** Nachfahren, Route verlassen: Ansage */
  offRouteVoice: boolean;
  /** Nachfahren, Route verlassen: Vibration und Mitteilung */
  offRouteAlert: boolean;
  /** Nachfahren: Ansage am Ziel */
  arriveVoice: boolean;
  /** Nachfahren: Abbiegehinweise per Sprache */
  turnHints: boolean;
};

const DEFAULTS: Settings = { voice: true, hints: true, announceKm: 0, powerSave: false, stillReminder: true, batteryWarn: true, peakAlert: true, offRouteVoice: true, offRouteAlert: true, arriveVoice: true, turnHints: false };

export function getRecSettings(): Settings {
  try {
    const s = JSON.parse(getSetting('recSettings') ?? '{}') as Partial<Settings> & { offRouteWarn?: boolean };
    // Bis 00.00.130 gab es für „Route verlassen“ nur einen Schalter für Ansage und Mitteilung zusammen
    const old = s.offRouteWarn == null ? {} : { offRouteVoice: s.offRouteWarn, offRouteAlert: s.offRouteWarn };
    return { ...DEFAULTS, ...old, ...s };
  } catch {
    return DEFAULTS;
  }
}

/** Was gerade gilt: Ist ein Hauptschalter aus, sind auch die einzelnen Ansagen bzw. Hinweise aus */
function active(): Settings {
  const s = getRecSettings();
  return {
    ...s,
    ...(!s.voice && { announceKm: 0 as const, turnHints: false, offRouteVoice: false, arriveVoice: false }),
    ...(!s.hints && { peakAlert: false, stillReminder: false, batteryWarn: false, offRouteAlert: false }),
  };
}

export function setRecSettings(s: Partial<Settings>) {
  setSetting('recSettings', JSON.stringify({ ...getRecSettings(), ...s }));
}

/* ---------- Ablauf ---------- */

function load(): Extra | null {
  try {
    const v = getSetting(KEY);
    return v ? JSON.parse(v) : null;
  } catch {
    return null;
  }
}

function save(e: Extra) {
  setSetting(KEY, JSON.stringify(e));
}

export async function prepareExtras() {
  const s = active();
  if (s.stillReminder || s.batteryWarn || s.peakAlert || s.offRouteAlert) {
    try {
      await Notifications.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true } });
    } catch {
      // ohne Erlaubnis keine Hinweise
    }
  }
}

export function startExtras(resume = false) {
  const old = resume ? load() : null;
  if (!resume) resetNav();
  const s = getRecSettings();
  const step = s.announceKm * 1000;
  save({
    lat: null,
    lon: null,
    dist: old?.dist ?? 0,
    nextAnnounce: old?.nextAnnounce ?? step,
    lastMove: Date.now(),
    lastResched: 0,
    lastBattery: 0,
    warned: old?.warned ?? [],
    last: null,
    peaks: old?.peaks ?? [],
  });
}

export async function stopExtras(keep = false) {
  if (!keep) setSetting(KEY, '');
  try {
    await Notifications.cancelScheduledNotificationAsync(STILL_ID);
  } catch {
    // nichts geplant
  }
}

/** Wird mit jedem Paket neuer GPS-Punkte aufgerufen (auch im Hintergrund). `ride`: Bus oder Auto, dort zählen keine Gipfel. */
export async function onLocations(locs: Loc[], startedAt: number, ride = false) {
  const e = load();
  if (!e) return;
  const s = active();
  let moved = false;
  for (const l of locs) {
    if (l.acc != null && l.acc > 35) continue;
    if (e.lat != null && e.lon != null) {
      const d = haversine(e.lat, e.lon, l.lat, l.lon);
      e.dist += d;
      if (d > 3) moved = true;
    }
    e.lat = l.lat;
    e.lon = l.lon;
  }
  const now = Date.now();
  if (moved) e.lastMove = now;

  // Nachfahren: Fortschritt, Warnung beim Verlassen, Abbiegehinweise
  const good = [...locs].reverse().find((l) => l.acc == null || l.acc <= 35);
  if (good && getSetting('guideTour')) {
    try {
      await navOnLocation(good.lat, good.lon, s);
    } catch {
      // Nachfahren ist eine Zugabe
    }
  }

  // Gipfel: dieselbe Erkennung wie bei der gespeicherten Tour, hier nur auf den neuen Punkten
  if (s.peakAlert && !ride && locs.length) {
    try {
      const pts = (e.last ? [e.last, ...locs] : locs).map((l) => ({ ...l, ele: null, speed: null, seg: 0 }));
      for (const p of findPeaks(pts)) {
        if (e.peaks?.includes(p.id)) continue;
        e.peaks = [...(e.peaks ?? []), p.id];
        await Notifications.scheduleNotificationAsync({
          content: { title: `Gipfel erreicht: ${p.name}`, body: p.ele != null ? `${Math.round(p.ele).toLocaleString('de-DE')} m, ist in deiner Tour vermerkt.` : 'Ist in deiner Tour vermerkt.', sound: true },
          trigger: null,
        });
      }
    } catch {
      // keine Erlaubnis für Mitteilungen
    }
  }
  if (locs.length) e.last = locs[locs.length - 1];

  // Sprachansage
  if (s.announceKm > 0) {
    const step = s.announceKm * 1000;
    if (e.nextAnnounce <= 0) e.nextAnnounce = step;
    if (e.dist >= e.nextAnnounce) {
      const km = Math.floor(e.dist / step) * s.announceKm;
      e.nextAnnounce = (Math.floor(e.dist / step) + 1) * step;
      Speech.speak(`${km} Kilometer. ${spokenDuration((now - startedAt) / 1000)}.`, {
        language: 'de-DE',
        useApplicationAudioSession: false,
      });
    }
  }

  // Hinweis bei Stillstand: bei Bewegung den geplanten Hinweis nach hinten schieben
  if (s.stillReminder && moved && now - e.lastResched > 60_000) {
    e.lastResched = now;
    try {
      await Notifications.cancelScheduledNotificationAsync(STILL_ID);
      await Notifications.scheduleNotificationAsync({
        identifier: STILL_ID,
        content: { title: 'Aufzeichnung läuft noch', body: `Du bist seit ${STILL_MINUTES} Minuten nicht unterwegs. Tour beenden?`, sound: true },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: STILL_MINUTES * 60 },
      });
    } catch {
      // keine Erlaubnis
    }
  }

  // Akku alle 5 Minuten prüfen
  if (s.batteryWarn && now - e.lastBattery > 5 * 60_000) {
    e.lastBattery = now;
    try {
      const level = Math.round((await Battery.getBatteryLevelAsync()) * 100);
      for (const limit of [20, 10]) {
        if (level > 0 && level <= limit && !e.warned.includes(limit)) {
          e.warned.push(limit);
          await Notifications.scheduleNotificationAsync({
            content: { title: `Akku nur noch ${level} %`, body: 'Die Aufzeichnung läuft weiter. Denk ans Laden oder beende die Tour.', sound: true },
            trigger: null,
          });
        }
      }
    } catch {
      // Akkustand nicht verfügbar
    }
  }
  save(e);
}

function spokenDuration(sec: number) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  if (h === 0) return `${m} Minuten`;
  return `${h === 1 ? 'eine Stunde' : `${h} Stunden`} ${m} Minuten`;
}
