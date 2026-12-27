// Zusatzfunktionen während der Aufzeichnung, die auch bei gesperrtem iPhone laufen:
// Sprachansage alle x km, Meldung am Gipfel, Hinweis bei langem Stillstand, Warnung bei niedrigem Akku.
// Alles hier muss sehr sparsam rechnen, sonst beendet iOS die App im Hintergrund.
import * as Battery from 'expo-battery';
import * as Notifications from 'expo-notifications';

import { announce } from './announce';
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
  stillSaid?: boolean; // Stillstand schon angesagt
};

const KEY = 'recExtra';
const STILL_ID = 'touren-stillstand';
const STILL_MINUTES = 15;
const STILL_TITLE = 'Aufzeichnung läuft noch';
const STILL_TEXT = `Du bist seit ${STILL_MINUTES} Minuten nicht unterwegs. Tour beenden?`;

/* ---------- Einstellungen ---------- */

/** Je Ereignis zwei Schalter: `…Voice` wird gesprochen, `…Show` erscheint als Mitteilung im Display */
export type Settings = {
  /** Hauptschalter für alles, was gesprochen wird */
  voice: boolean;
  /** Hauptschalter für alles, was als Mitteilung im Display erscheint */
  hints: boolean;
  /** Distanz und Zeit: jeden oder alle 5 Kilometer */
  announceKm: 1 | 5;
  kmVoice: boolean;
  kmShow: boolean;
  turnVoice: boolean;
  turnShow: boolean;
  offRouteVoice: boolean;
  offRouteShow: boolean;
  peakVoice: boolean;
  peakShow: boolean;
  arriveVoice: boolean;
  arriveShow: boolean;
  stillVoice: boolean;
  stillShow: boolean;
  batteryVoice: boolean;
  batteryShow: boolean;
  powerSave: boolean;
};

const DEFAULTS: Settings = {
  voice: true, hints: true, announceKm: 1,
  kmVoice: true, kmShow: false,
  turnVoice: true, turnShow: true,
  offRouteVoice: true, offRouteShow: true,
  peakVoice: true, peakShow: true,
  arriveVoice: true, arriveShow: true,
  stillVoice: false, stillShow: true,
  batteryVoice: true, batteryShow: true,
  powerSave: false,
};

/** Bis 00.00.136 hieß es anders und gab es nur einen Teil der Schalter. Was es schon gab, bleibt, wie es war. */
type OldSettings = { announceKm: 0 | 1 | 5; offRouteWarn: boolean; offRouteAlert: boolean; peakAlert: boolean; stillReminder: boolean; batteryWarn: boolean };

export function getRecSettings(): Settings {
  try {
    const { announceKm, offRouteWarn, offRouteAlert, peakAlert, stillReminder, batteryWarn, ...s } = JSON.parse(getSetting('recSettings') ?? '{}') as Partial<Omit<Settings, 'announceKm'> & OldSettings>;
    const old: Partial<Settings> = {
      announceKm: announceKm === 5 ? 5 : 1,
      offRouteVoice: offRouteWarn,
      offRouteShow: offRouteAlert ?? offRouteWarn,
      peakShow: peakAlert,
      stillShow: stillReminder,
      batteryShow: batteryWarn,
    };
    const known = Object.fromEntries(Object.entries(old).filter(([, v]) => v != null));
    return { ...DEFAULTS, ...known, ...s };
  } catch {
    return { ...DEFAULTS };
  }
}

/** Was gerade gilt: Ist ein Hauptschalter aus, sind auch die einzelnen Ansagen bzw. Hinweise aus */
function active(): Settings {
  const s = getRecSettings();
  for (const k of Object.keys(s) as (keyof Settings)[]) {
    if ((k.endsWith('Voice') && !s.voice) || (k.endsWith('Show') && !s.hints)) Object.assign(s, { [k]: false });
  }
  return s;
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
  if ((Object.keys(s) as (keyof Settings)[]).some((k) => k.endsWith('Show') && s[k])) {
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
  const step = getRecSettings().announceKm * 1000;
  save({
    lat: null,
    lon: null,
    dist: old?.dist ?? 0,
    nextAnnounce: old?.nextAnnounce || step,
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
  if ((s.peakVoice || s.peakShow) && !ride && locs.length) {
    const pts = (e.last ? [e.last, ...locs] : locs).map((l) => ({ ...l, ele: null, speed: null, seg: 0 }));
    for (const p of findPeaks(pts)) {
      if (e.peaks?.includes(p.id)) continue;
      e.peaks = [...(e.peaks ?? []), p.id];
      const title = `Gipfel erreicht: ${p.name}`;
      await announce(s.peakVoice, s.peakShow, p.ele != null ? `${title}, ${Math.round(p.ele)} Meter` : title, p.ele != null ? `${title}, ${Math.round(p.ele).toLocaleString('de-DE')} m` : title);
    }
  }
  if (locs.length) e.last = locs[locs.length - 1];

  // Distanz und Zeit. Weitergezählt wird auch ohne Ansage, damit nach dem Einschalten nichts nachgeholt wird.
  const step = s.announceKm * 1000;
  const following = (Math.floor(e.dist / step) + 1) * step;
  // Unterwegs zwischen „Jeden km“ und „Alle 5 km“ gewechselt
  if (e.nextAnnounce % step !== 0 || e.nextAnnounce > following) e.nextAnnounce = following;
  if (e.dist >= e.nextAnnounce) {
    const km = Math.floor(e.dist / step) * s.announceKm;
    e.nextAnnounce = following;
    await announce(s.kmVoice, s.kmShow, `${km} Kilometer. ${spokenDuration((now - startedAt) / 1000)}.`, undefined, 'touren-distanz');
  }

  // Stillstand als Ansage: Das iPhone kann sie nicht im Voraus planen, sie kommt mit dem nächsten Standort nach der Zeit
  if (moved) e.stillSaid = false;
  else if (s.stillVoice && !e.stillSaid && now - e.lastMove >= STILL_MINUTES * 60_000) {
    e.stillSaid = true;
    await announce(true, false, `${STILL_TITLE}. ${STILL_TEXT}`);
  }
  // Stillstand im Display: bei Bewegung den geplanten Hinweis nach hinten schieben
  if (s.stillShow && moved && now - e.lastResched > 60_000) {
    e.lastResched = now;
    try {
      await Notifications.cancelScheduledNotificationAsync(STILL_ID);
      await Notifications.scheduleNotificationAsync({
        identifier: STILL_ID,
        content: { title: STILL_TITLE, body: STILL_TEXT, sound: true },
        trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: STILL_MINUTES * 60 },
      });
    } catch {
      // keine Erlaubnis
    }
  }

  // Akku alle 5 Minuten prüfen
  if ((s.batteryVoice || s.batteryShow) && now - e.lastBattery > 5 * 60_000) {
    e.lastBattery = now;
    try {
      const level = Math.round((await Battery.getBatteryLevelAsync()) * 100);
      for (const limit of [20, 10]) {
        if (level > 0 && level <= limit && !e.warned.includes(limit)) {
          e.warned.push(limit);
          await announce(s.batteryVoice, s.batteryShow, `Akku nur noch ${level} Prozent.`, `Akku nur noch ${level} %`);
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
  if (h === 0) return m === 1 ? 'Eine Minute' : `${m} Minuten`;
  return `${h === 1 ? 'Eine Stunde' : `${h} Stunden`} ${m === 1 ? 'eine Minute' : `${m} Minuten`}`;
}
