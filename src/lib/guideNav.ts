// Nachfahren einer Vorlage: Fortschritt auf der Linie, Restweg, Warnung beim Verlassen
// der Route und Abbiegehinweise. Läuft im Standort-Task mit (auch bei gesperrtem iPhone),
// deshalb wird die Linie einmal aufbereitet und im Speicher gehalten.
import * as Notifications from 'expo-notifications';
import * as Speech from 'expo-speech';
import { AppState, Vibration } from 'react-native';

import { getPlan, getSetting, getSport, getTour, setSetting } from './db';
import { haversine } from './geo';
import { planTime, timeMode } from './planTime';
import { bikeSpeed, bikeTime, brouterProfile, hikingTime, type RoutePoint } from './routing';

export type Turn = { d: number; dir: string };
export type NavGuide = {
  key: string;
  name: string;
  line: RoutePoint[];
  cum: number[];
  asc: number[];
  total: number;
  duration: number;
  turns: Turn[];
  /** true = Rückweg zum Start ist aktiv */
  back: boolean;
};
export type NavState = {
  key: string;
  idx: number;
  along: number;
  offDist: number;
  off: boolean;
  offCount: number;
  turn: number;
  arrived: boolean;
  remaining: number;
  ascentLeft: number;
  timeLeft: number;
  t: number;
};

const OFF_LIMIT = 50;
const BACK_ON = 30;

/* ---------- Vorlage laden ---------- */

let cache: NavGuide | null = null;
let quickKey = '';

/** Linie der Vorlage (geplante Tour „p:<id>“ oder aufgezeichnete Tour <id>) */
export function guideSource(): { key: string; line: RoutePoint[]; name: string; duration: number; sport: string; planId: number | null; tourId: number | null } | null {
  const raw = getSetting('guideTour') ?? '';
  if (raw.startsWith('p:')) {
    const plan = getPlan(Number(raw.slice(2)));
    if (!plan) return null;
    const line = JSON.parse(plan.line) as RoutePoint[];
    return { key: `${raw}|${plan.line.length}`, line, name: plan.name, duration: planTime(line, plan.sport, plan.duration).main, sport: plan.sport, planId: plan.id, tourId: null };
  }
  const id = Number(raw);
  if (!id) return null;
  const t = getTour(id);
  if (!t?.line) return null;
  return { key: `${raw}|${t.line.length}`, line: JSON.parse(t.line), name: t.name, duration: t.moving_time, sport: t.sport, planId: null, tourId: id };
}

export type BackRoute = { line: RoutePoint[]; duration: number; for?: string };

/** Weg zum Start, gehört immer zur gerade gewählten Vorlage */
export function getBackRoute(): BackRoute | null {
  try {
    const v = getSetting('guideBack');
    const b = v ? (JSON.parse(v) as BackRoute) : null;
    return b && b.for === (getSetting('guideTour') ?? '') ? b : null;
  } catch {
    return null;
  }
}

export function setBackRoute(b: BackRoute | null) {
  setSetting('guideBack', b ? JSON.stringify({ ...b, for: getSetting('guideTour') ?? '' }) : '');
}

export function loadNavGuide(): NavGuide | null {
  const raw = getSetting('guideTour') ?? '';
  if (!raw) return null;
  const backRaw = getSetting('guideBack') ?? '';
  const rev = getSetting('guideRev') ?? '';
  // Schneller Test, ob sich nichts geändert hat (guideRev ändert sich bei jedem Speichern einer Planung)
  const quick = `${raw}#${backRaw.length}#${rev}#${timeMode()}`;
  if (cache && quickKey === quick) return cache;
  const src = guideSource();
  if (!src || src.line.length < 2) return null;
  quickKey = quick;
  const back = getBackRoute();
  const line = back && back.line.length > 1 ? back.line : src.line;
  const g = prepare(line);
  cache = {
    key: `${src.key}#${backRaw.length}#${rev}`,
    name: back ? 'Zurück zum Start' : src.name,
    line,
    ...g,
    duration: back ? back.duration : src.duration || estimate(g.total, g.asc[g.asc.length - 1], src.sport),
    back: !!back,
  };
  return cache;
}

function estimate(distance: number, ascent: number, sport: string) {
  const s = getSport(sport);
  const { profile, kind } = brouterProfile(s?.icon, s?.name);
  return kind === 'rad' ? bikeTime(distance, ascent, bikeSpeed(profile)) : hikingTime(distance, ascent, ascent);
}

function prepare(line: RoutePoint[]) {
  const cum = [0];
  const asc = [0];
  let ref: number | null = null;
  let up = 0;
  for (let i = 1; i < line.length; i++) {
    cum.push(cum[i - 1] + haversine(line[i - 1][1], line[i - 1][0], line[i][1], line[i][0]));
    const e = line[i][2] ?? line[i - 1][2];
    if (e != null) {
      if (ref == null) ref = e;
      else if (e - ref >= 4) {
        up += e - ref;
        ref = e;
      } else if (ref - e >= 4) ref = e;
    }
    asc.push(up);
  }
  const total = cum[cum.length - 1];
  return { cum, asc, total, turns: findTurns(line, cum) };
}

/* ---------- Geometrie ---------- */

function bearing(a: RoutePoint, b: RoutePoint) {
  const toRad = Math.PI / 180;
  const y = Math.sin((b[0] - a[0]) * toRad) * Math.cos(b[1] * toRad);
  const x = Math.cos(a[1] * toRad) * Math.sin(b[1] * toRad) - Math.sin(a[1] * toRad) * Math.cos(b[1] * toRad) * Math.cos((b[0] - a[0]) * toRad);
  return (Math.atan2(y, x) * 180) / Math.PI;
}

/** Punkt auf der Linie bei Distanz d */
function pointAt(line: RoutePoint[], cum: number[], d: number, hint: number): [RoutePoint, number] {
  let i = Math.max(0, Math.min(hint, line.length - 2));
  while (i > 0 && cum[i] > d) i--;
  while (i < line.length - 2 && cum[i + 1] < d) i++;
  const seg = cum[i + 1] - cum[i] || 1;
  const f = Math.max(0, Math.min(1, (d - cum[i]) / seg));
  return [[line[i][0] + (line[i + 1][0] - line[i][0]) * f, line[i][1] + (line[i + 1][1] - line[i][1]) * f], i];
}

/**
 * Abbiegestellen aus der Form der Linie: Richtung 25 m vor und nach einem Punkt vergleichen.
 * Ab 45° gilt es als Abbiegen, ab 120° als scharfes Abbiegen.
 */
export function findTurns(line: RoutePoint[], cum: number[]): Turn[] {
  const total = cum[cum.length - 1];
  const raw: { d: number; a: number }[] = [];
  let h1 = 0;
  let h2 = 0;
  let lastD = -Infinity;
  for (let i = 1; i < line.length - 1; i++) {
    const d = cum[i];
    if (d < 30 || d > total - 30 || d - lastD < 5) continue;
    lastD = d;
    const [a, j1] = pointAt(line, cum, d - 25, h1);
    const [b, j2] = pointAt(line, cum, d + 25, h2);
    h1 = j1;
    h2 = j2;
    let diff = bearing(line[i], b) - bearing(a, line[i]);
    while (diff > 180) diff -= 360;
    while (diff < -180) diff += 360;
    if (Math.abs(diff) >= 45) raw.push({ d, a: diff });
  }
  // Nahe beieinanderliegende Stellen zusammenfassen, die stärkste zählt
  const out: Turn[] = [];
  let group: { d: number; a: number } | null = null;
  const flush = () => {
    if (!group) return;
    const side = group.a > 0 ? 'rechts' : 'links';
    out.push({ d: group.d, dir: Math.abs(group.a) >= 120 ? `scharf ${side}` : side });
  };
  for (const r of raw) {
    if (group && r.d - group.d < 30) {
      if (Math.abs(r.a) > Math.abs(group.a)) group = r;
    } else {
      flush();
      group = r;
    }
  }
  flush();
  return out;
}

/** Nächster Punkt auf der Linie zwischen den Abschnitten from..to */
function nearest(g: NavGuide, lat: number, lon: number, from: number, to: number) {
  const kx = 111320 * Math.cos((lat * Math.PI) / 180);
  const ky = 110540;
  let best = { i: 0, f: 0, dist: Infinity };
  for (let i = Math.max(0, from); i < Math.min(g.line.length - 1, to); i++) {
    const ax = (g.line[i][0] - lon) * kx;
    const ay = (g.line[i][1] - lat) * ky;
    const bx = (g.line[i + 1][0] - lon) * kx;
    const by = (g.line[i + 1][1] - lat) * ky;
    const dx = bx - ax;
    const dy = by - ay;
    const len = dx * dx + dy * dy;
    const f = len > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
    const px = ax + dx * f;
    const py = ay + dy * f;
    const dist = Math.sqrt(px * px + py * py);
    if (dist < best.dist) best = { i, f, dist };
  }
  return best;
}

/** Linie für die Positionssuche aufbereiten (z. B. die Planung selbst, ohne Rückweg) */
export function makeGuide(line: RoutePoint[], name = ''): NavGuide {
  const g = prepare(line);
  return { key: '', name, line, ...g, duration: 0, back: false };
}

/** Wie locate, aber nur ab Abschnitt from bis zum Ende (für Wegpunkte in Reihenfolge) */
export function locateFrom(g: NavGuide, lat: number, lon: number, from: number) {
  const n = nearest(g, lat, lon, from, g.line.length);
  return { idx: n.i, dist: n.dist, along: g.cum[n.i] + (g.cum[n.i + 1] - g.cum[n.i]) * n.f };
}

/** Position auf der Linie: zuerst kurz vor und nach dem letzten Fortschritt suchen (wichtig bei Rundtouren) */
export function locate(g: NavGuide, lat: number, lon: number, lastIdx: number | null) {
  let n = lastIdx == null ? nearest(g, lat, lon, 0, g.line.length) : nearest(g, lat, lon, lastIdx - 20, lastIdx + 400);
  if (lastIdx != null && n.dist > 100) {
    const all = nearest(g, lat, lon, 0, g.line.length);
    if (all.dist < n.dist - 50) n = all;
  }
  const along = g.cum[n.i] + (g.cum[n.i + 1] - g.cum[n.i]) * n.f;
  return { idx: n.i, dist: n.dist, along };
}

/* ---------- Unterwegs ---------- */

function say(text: string) {
  Speech.speak(text, { language: 'de-DE', useApplicationAudioSession: false });
}

async function alert(title: string, body: string) {
  Vibration.vibrate([0, 400, 200, 400]);
  if (AppState.currentState !== 'active') {
    try {
      await Notifications.scheduleNotificationAsync({ content: { title, body, sound: true }, trigger: null });
    } catch {
      // keine Erlaubnis
    }
  }
}

export function getNavState(): NavState | null {
  try {
    const v = getSetting('navState');
    return v ? JSON.parse(v) : null;
  } catch {
    return null;
  }
}

export function resetNav() {
  setSetting('navState', '');
}

/** Wird mit jedem Paket neuer GPS-Punkte aufgerufen (während der Aufzeichnung) */
export async function navOnLocation(lat: number, lon: number, opts: { offRouteWarn: boolean; turnHints: boolean }) {
  const g = loadNavGuide();
  if (!g) return;
  const old = getNavState();
  const st: NavState = old && old.key === g.key
    ? old
    : { key: g.key, idx: 0, along: 0, offDist: 0, off: false, offCount: 0, turn: -1, arrived: false, remaining: g.total, ascentLeft: 0, timeLeft: g.duration, t: 0 };
  const fresh = !old || old.key !== g.key;
  const pos = locate(g, lat, lon, fresh ? null : st.idx);
  st.offDist = pos.dist;
  if (pos.dist <= OFF_LIMIT * 2 || fresh) {
    // Fortschritt nur übernehmen, wenn man in der Nähe der Linie ist
    st.idx = pos.idx;
    st.along = pos.along;
  }
  st.remaining = Math.max(0, g.total - st.along);
  st.ascentLeft = Math.max(0, g.asc[g.asc.length - 1] - g.asc[st.idx]);
  st.timeLeft = g.total > 0 ? g.duration * (st.remaining / g.total) : 0;
  st.t = Date.now();

  // Route verlassen / wieder darauf
  if (pos.dist > OFF_LIMIT) st.offCount++;
  else st.offCount = 0;
  if (!st.off && st.offCount >= 2) {
    st.off = true;
    if (opts.offRouteWarn) {
      say('Achtung, du hast die Route verlassen.');
      await alert('Route verlassen', `Du bist ${Math.round(pos.dist)} m von der Route entfernt.`);
    }
  } else if (st.off && pos.dist < BACK_ON) {
    st.off = false;
    if (opts.offRouteWarn) say('Wieder auf der Route.');
  }

  // Abbiegehinweise etwa 60 m vorher
  if (opts.turnHints && !st.off) {
    const next = g.turns.findIndex((t) => t.d > st.along);
    if (next >= 0 && next > st.turn) {
      const ahead = g.turns[next].d - st.along;
      if (ahead <= 70) {
        st.turn = next;
        say(ahead < 25 ? `Jetzt ${g.turns[next].dir}.` : `In ${Math.round(ahead / 10) * 10} Metern ${g.turns[next].dir}.`);
      }
    }
  }
  if (!st.arrived && st.remaining < 30 && g.total > 200) {
    st.arrived = true;
    if (opts.turnHints || opts.offRouteWarn) say(g.back ? 'Du bist zurück am Start.' : 'Ziel erreicht.');
  }
  setSetting('navState', JSON.stringify(st));
}
