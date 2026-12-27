import * as SQLite from 'expo-sqlite';

import { computeStats, simplifyLine, type SpeedKind, type TourStats, type TrackPoint } from './geo';
import { geoidHeight } from './geoid';
import { findPeaks, mergePeaks, type PeakVisit } from './peaks';
import { type RestoreResult, restoreFrom } from './restoreDb';
import { brouterProfile, speedKind } from './routing';
import { applyDelta, getStand, setupSync, type Stand, touchTour, writeDelta } from './syncDb';
import { emptyTrash, listTrash, restoreTrash, setupTrash, toTrash } from './trash';

// Alle Daten liegen nur in dieser Datei auf dem iPhone.
const db = SQLite.openDatabaseSync('touren.db');

db.execSync(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS tours (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    sport TEXT NOT NULL,
    started_at INTEGER NOT NULL,
    ended_at INTEGER,
    distance REAL DEFAULT 0,
    total_time REAL DEFAULT 0,
    moving_time REAL DEFAULT 0,
    ascent REAL DEFAULT 0,
    descent REAL DEFAULT 0,
    min_ele REAL,
    max_ele REAL,
    avg_speed REAL DEFAULT 0,
    max_speed REAL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS points (
    tour_id INTEGER NOT NULL,
    t INTEGER NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    ele REAL,
    acc REAL,
    speed REAL,
    seg INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_points_tour ON points (tour_id, t);
  CREATE TABLE IF NOT EXISTS matched_points (
    tour_id INTEGER NOT NULL,
    i INTEGER NOT NULL,
    t REAL NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    ele REAL,
    acc REAL,
    speed REAL,
    seg INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX IF NOT EXISTS idx_matched_tour ON matched_points (tour_id, i);
  CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT);
  CREATE TABLE IF NOT EXISTS sports (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    icon TEXT NOT NULL,
    sort INTEGER NOT NULL DEFAULT 0,
    hidden INTEGER NOT NULL DEFAULT 0
  );
  INSERT OR IGNORE INTO sports (id, name, icon, sort) VALUES
    ('wandern', 'Wandern', 'hike', 0),
    ('rad', 'Fahrrad', 'bike', 1),
    ('mtb', 'Mountainbike', 'mtb', 2),
    ('laufen', 'Laufen', 'run', 3),
    ('fahrt', 'Fahrt', 'car', 999);
`);

db.execSync(`
  CREATE TABLE IF NOT EXISTS collections (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS tour_collections (
    tour_id INTEGER NOT NULL,
    collection_id INTEGER NOT NULL,
    PRIMARY KEY (tour_id, collection_id)
  );
  CREATE TABLE IF NOT EXISTS markers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    tour_id INTEGER NOT NULL,
    t INTEGER NOT NULL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    kind TEXT NOT NULL,
    note TEXT
  );
  CREATE TABLE IF NOT EXISTS plans (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    sport TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    waypoints TEXT NOT NULL,
    line TEXT NOT NULL,
    routed INTEGER NOT NULL DEFAULT 1,
    distance REAL DEFAULT 0,
    ascent REAL DEFAULT 0,
    descent REAL DEFAULT 0,
    duration REAL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS tour_peaks (
    tour_id INTEGER NOT NULL,
    peak_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    ele REAL,
    lat REAL NOT NULL,
    lon REAL NOT NULL,
    t INTEGER NOT NULL,
    PRIMARY KEY (tour_id, peak_id)
  );
`);

// Höhen aus dem Geländemodell je Tour als JSON [[t, Höhe], …] (siehe dem.ts), '' = nicht verfügbar
db.execSync('CREATE TABLE IF NOT EXISTS tour_dem (tour_id INTEGER PRIMARY KEY, data TEXT NOT NULL)');

// Eigenes Tempo je Tour als Zwischenspeicher (siehe planTime.ts), stamp = Stand der Tour bei der Auswertung
db.execSync('CREATE TABLE IF NOT EXISTS tour_pace (tour_id INTEGER PRIMARY KEY, stamp TEXT NOT NULL, data TEXT NOT NULL)');

// Spalten, die später dazugekommen sind
// done: von Hand gesetzt, wann die Planung gemacht wurde. 0 = offen, leer = aus den Touren ermittelt (siehe planLink.ts)
for (const col of ['rating INTEGER', 'source TEXT', 'ways TEXT', 'done INTEGER']) {
  try {
    db.execSync(`ALTER TABLE plans ADD COLUMN ${col}`);
  } catch {
    // Spalte gibt es schon
  }
}
// ele_fix: 1 = Höhen der aufgezeichneten Punkte sind auf Meereshöhe umgerechnet (siehe fixGeoidHeights)
for (const col of ['place TEXT', 'line TEXT', 'source TEXT', 'notes TEXT', 'rating INTEGER', 'ways TEXT', 'ele_fix INTEGER']) {
  try {
    db.execSync(`ALTER TABLE tours ADD COLUMN ${col}`);
  } catch {
    // Spalte gibt es schon
  }
}

setupSync(db);
setupTrash(db);

// Startort je Planung als Zwischenspeicher (siehe places.ts), key = gerundeter Startpunkt
db.execSync('CREATE TABLE IF NOT EXISTS start_places (key TEXT PRIMARY KEY, place TEXT NOT NULL)');

/* ---------- Sportarten ---------- */

export type Sport = { id: string; name: string; icon: string; sort: number; hidden: number };

/**
 * Sportart für Bus und Auto. Solche Aufzeichnungen zählen nirgends mit: nicht bei den Touren, in der Statistik,
 * bei Gipfeln, Strecken und dem eigenen Tempo. Deshalb liefern `listTours` und `listPeakVisits` sie nicht.
 */
export const RIDE = 'fahrt';

/** Alle Sportarten mit „Fahrt“ (immer zuletzt), z. B. zum Aufzeichnen */
export function listSports(): Sport[] {
  return db.getAllSync<Sport>(`SELECT * FROM sports WHERE hidden = 0 OR id = '${RIDE}' ORDER BY id = '${RIDE}', sort, name`);
}

/** Sportarten, die mitzählen, also ohne „Fahrt“ */
export const tourSports = () => listSports().filter((s) => s.id !== RIDE);

/** Liefert auch ausgeblendete Sportarten, damit alte Touren ihren Namen behalten. */
export function getSport(id: string): Sport | null {
  return db.getFirstSync<Sport>('SELECT * FROM sports WHERE id = ?', id);
}

export function addSport(name: string, icon: string): string {
  const id = `s${Date.now()}`;
  const max = db.getFirstSync<{ m: number | null }>('SELECT MAX(sort) AS m FROM sports WHERE id <> ?', RIDE)?.m ?? 0;
  db.runSync('INSERT INTO sports (id, name, icon, sort) VALUES (?, ?, ?, ?)', id, name, icon, max + 1);
  return id;
}

export function updateSport(id: string, name: string, icon: string) {
  db.runSync('UPDATE sports SET name = ?, icon = ? WHERE id = ?', name, icon, id);
}

/** Neue Reihenfolge der Sportarten speichern (ids in gewünschter Reihenfolge). */
export function reorderSports(ids: string[]) {
  db.withTransactionSync(() => {
    ids.forEach((id, i) => db.runSync('UPDATE sports SET sort = ? WHERE id = ?', i + 1, id));
  });
}

/** Sportart aus der Auswahl entfernen. Touren mit dieser Sportart bleiben erhalten. */
export function hideSport(id: string) {
  db.runSync('UPDATE sports SET hidden = 1 WHERE id = ?', id);
  if (getLastSport() === id) db.runSync('DELETE FROM state WHERE key = ?', 'lastSport');
}

export function getLastSport(): string | null {
  return db.getFirstSync<{ value: string }>('SELECT value FROM state WHERE key = ?', 'lastSport')?.value ?? null;
}

/** „Fahrt“ wird nicht gemerkt, sonst wäre sie bei der nächsten Tour vorausgewählt */
export function setLastSport(id: string) {
  if (id === RIDE) return;
  db.runSync('INSERT OR REPLACE INTO state (key, value) VALUES (?, ?)', 'lastSport', id);
}

export type Tour = {
  id: number;
  name: string;
  sport: string;
  started_at: number;
  ended_at: number | null;
  distance: number;
  total_time: number;
  moving_time: number;
  ascent: number;
  descent: number;
  min_ele: number | null;
  max_ele: number | null;
  avg_speed: number;
  max_speed: number;
  place: string | null;
  /** vereinfachte Route als JSON [[lon, lat], ...] für Vorschau und Übersichtskarte */
  line: string | null;
  source: string | null;
  notes: string | null;
  rating: number | null;
  /** Wegarten als JSON (Meter je Art), aus der Planung oder per BRouter ermittelt */
  ways: string | null;
};

/* ---------- Zustand der laufenden Aufzeichnung ---------- */

export type RecordingState = { tourId: number; seg: number; paused: boolean } | null;

export function getRecordingState(): RecordingState {
  const row = db.getFirstSync<{ value: string }>('SELECT value FROM state WHERE key = ?', 'recording');
  return row ? (JSON.parse(row.value) as RecordingState) : null;
}

export function setRecordingState(s: RecordingState) {
  if (s) db.runSync('INSERT OR REPLACE INTO state (key, value) VALUES (?, ?)', 'recording', JSON.stringify(s));
  else db.runSync('DELETE FROM state WHERE key = ?', 'recording');
}

/* ---------- Touren ---------- */

export function createTour(sport: string, startedAt: number): number {
  const name = defaultName(sport, startedAt);
  // ele_fix = 1: der Recorder speichert die Höhe schon auf Meereshöhe umgerechnet
  const r = db.runSync('INSERT INTO tours (name, sport, started_at, ele_fix) VALUES (?, ?, ?, 1)', name, sport, startedAt);
  return Number(r.lastInsertRowId);
}

function defaultName(sport: string, t: number) {
  const h = new Date(t).getHours();
  const tageszeit = h < 11 ? 'Morgen' : h < 14 ? 'Mittag' : h < 18 ? 'Nachmittag' : 'Abend';
  return `${sportWord(sport)} am ${tageszeit}`;
}

/** Wort für die Sportart in Namensvorschlägen, z. B. „Radtour“ */
export function sportWord(sport: string) {
  const known: Record<string, string> = { wandern: 'Wanderung', rad: 'Radtour', mtb: 'MTB-Tour', laufen: 'Lauf' };
  return known[sport] ?? getSport(sport)?.name ?? 'Tour';
}

export function addPoints(tourId: number, seg: number, pts: Omit<TrackPoint, 'seg'>[]) {
  db.withTransactionSync(() => {
    for (const p of pts) {
      db.runSync(
        'INSERT INTO points (tour_id, t, lat, lon, ele, acc, speed, seg) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        tourId, p.t, p.lat, p.lon, p.ele, p.acc, p.speed, seg,
      );
    }
  });
}

/**
 * Spur der Tour: an die Wege angepasst, wenn vorhanden, sonst wie aufgezeichnet.
 * Gibt es Höhen aus dem Geländemodell, ersetzen sie die GPS-Höhen (wie bei Komoot).
 */
export function getPoints(tourId: number): TrackPoint[] {
  const m = db.getAllSync<TrackPoint>(
    'SELECT t, lat, lon, ele, acc, speed, seg FROM matched_points WHERE tour_id = ? ORDER BY i',
    tourId,
  );
  const pts = m.length ? m : getRawPoints(tourId);
  return applyDem(pts, getDem(tourId));
}

/** Höhen aus dem Geländemodell ([t, Höhe] nach Zeit sortiert) auf die Punkte übertragen, zwischen den Stützstellen nach Zeit interpoliert */
function applyDem(pts: TrackPoint[], dem: [number, number][] | null): TrackPoint[] {
  if (!dem || dem.length < 2) return pts;
  let j = 0;
  return pts.map((p) => {
    while (j < dem.length - 2 && dem[j + 1][0] <= p.t) j++;
    const [ta, ea] = dem[j];
    const [tb, eb] = dem[j + 1];
    if (p.t <= ta) return { ...p, ele: ea };
    if (p.t >= tb) return { ...p, ele: eb };
    return { ...p, ele: ea + ((eb - ea) * (p.t - ta)) / (tb - ta) };
  });
}

/** null = noch nicht abgefragt, [] = abgefragt, aber nicht verfügbar */
export function getDem(tourId: number): [number, number][] | null {
  const r = db.getFirstSync<{ data: string }>('SELECT data FROM tour_dem WHERE tour_id = ?', tourId);
  if (!r) return null;
  try {
    return r.data ? (JSON.parse(r.data) as [number, number][]) : [];
  } catch {
    return [];
  }
}

/** Höhen aus dem Geländemodell speichern ([] = nicht verfügbar, null = vergessen) und neu berechnen */
export function setDem(tourId: number, dem: [number, number][] | null) {
  if (dem == null) db.runSync('DELETE FROM tour_dem WHERE tour_id = ?', tourId);
  else db.runSync('INSERT OR REPLACE INTO tour_dem (tour_id, data) VALUES (?, ?)', tourId, dem.length ? JSON.stringify(dem) : '');
  const tour = getTour(tourId);
  if (tour?.ended_at) finishTour(tourId, tour.ended_at);
}

/** Eigenes Tempo einer Tour aus dem Zwischenspeicher */
export function getTourPace(tourId: number): { stamp: string; data: string } | null {
  return db.getFirstSync<{ stamp: string; data: string }>('SELECT stamp, data FROM tour_pace WHERE tour_id = ?', tourId);
}

export function setTourPace(tourId: number, stamp: string, data: string) {
  db.runSync('INSERT OR REPLACE INTO tour_pace (tour_id, stamp, data) VALUES (?, ?, ?)', tourId, stamp, data);
}

/** Tempo-Glättung je Sportart: Rad oder zu Fuß */
export function speedKindOf(sportId: string | null | undefined): SpeedKind {
  const sp = sportId ? getSport(sportId) : null;
  return speedKind(brouterProfile(sp?.icon, sp?.name).kind);
}

/**
 * Das Symbol 'mtb' war früher ein Berg und wurde deshalb auch für Bergsteigen und Ähnliches gewählt. Seit es ein
 * Fahrrad zeigt, bekommen diese Sportarten das Berg-Symbol. Sie zählen dann auch bei Tempo und Wegen als zu Fuß.
 */
export function fixMountainIcons() {
  const wrong = db
    .getAllSync<Sport>("SELECT * FROM sports WHERE icon = 'mtb' AND id <> 'mtb'")
    .filter((s) => /berg|alpin|hochtour|kletter|gipfel|wander/i.test(s.name) && !/rad|bike|mtb/i.test(s.name));
  for (const s of wrong) {
    updateSport(s.id, s.name, 'alpine');
    const tours = db.getAllSync<{ id: number; ended_at: number }>('SELECT id, ended_at FROM tours WHERE sport = ? AND ended_at IS NOT NULL', s.id);
    for (const t of tours) finishTour(t.id, t.ended_at);
  }
}

/**
 * expo-location liefert bei der Hintergrund-Aufzeichnung auf dem iPhone die Höhe über dem
 * GPS-Ellipsoid (ellipsoidalAltitude) statt über dem Meeresspiegel. Im Allgäu liegt das rund 47 m
 * zu hoch. Ältere Aufzeichnungen (und solche aus älteren Sicherungen) werden hier einmal umgerechnet.
 * Nur in der App aufgezeichnete Touren (source leer), importierte GPX-Dateien stimmen schon.
 */
export function fixGeoidHeights(): number {
  const tours = db.getAllSync<{ id: number }>('SELECT id FROM tours WHERE source IS NULL AND ele_fix IS NULL');
  for (const t of tours) {
    const p = db.getFirstSync<{ lat: number; lon: number }>('SELECT lat, lon FROM points WHERE tour_id = ? ORDER BY t LIMIT 1', t.id);
    db.withTransactionSync(() => {
      if (p) {
        // Die Geoid-Höhe ändert sich auf einer Tour kaum (unter 1 m auf 50 km), daher ein Wert je Tour
        const n = geoidHeight(p.lat, p.lon);
        db.runSync('UPDATE points SET ele = ele - ? WHERE tour_id = ? AND ele IS NOT NULL', n, t.id);
        db.runSync('UPDATE matched_points SET ele = ele - ? WHERE tour_id = ? AND ele IS NOT NULL', n, t.id);
      }
      db.runSync('UPDATE tours SET ele_fix = 1 WHERE id = ?', t.id);
    });
    const tour = getTour(t.id);
    if (tour?.ended_at) finishTour(t.id, tour.ended_at);
  }
  return tours.length;
}

/** Punkte genau so, wie das GPS sie aufgezeichnet hat */
export function getRawPoints(tourId: number): TrackPoint[] {
  return db.getAllSync<TrackPoint>(
    'SELECT t, lat, lon, ele, acc, speed, seg FROM points WHERE tour_id = ? ORDER BY t',
    tourId,
  );
}

export function hasMatchedPoints(tourId: number) {
  return !!db.getFirstSync('SELECT 1 FROM matched_points WHERE tour_id = ? LIMIT 1', tourId);
}

/** An Wege angepasste Spur speichern (null = wieder die Original-Punkte verwenden) und neu berechnen */
export function setMatchedPoints(tourId: number, pts: TrackPoint[] | null) {
  db.withTransactionSync(() => {
    db.runSync('DELETE FROM matched_points WHERE tour_id = ?', tourId);
    (pts ?? []).forEach((p, i) => {
      db.runSync(
        'INSERT INTO matched_points (tour_id, i, t, lat, lon, ele, acc, speed, seg) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        tourId, i, p.t, p.lat, p.lon, p.ele, p.acc, p.speed, p.seg,
      );
    });
    touchTour(db, tourId);
  });
  const tour = getTour(tourId);
  if (tour?.ended_at) finishTour(tourId, tour.ended_at);
}

export function getTour(id: number): Tour | null {
  return db.getFirstSync<Tour>('SELECT * FROM tours WHERE id = ?', id);
}

/** Alle Touren ohne Fahrten (siehe RIDE), neueste zuerst */
export function listTours(): Tour[] {
  return db.getAllSync<Tour>('SELECT * FROM tours WHERE ended_at IS NOT NULL AND sport <> ? ORDER BY started_at DESC', RIDE);
}

/** Alle Touren und Fahrten, neueste zuerst */
export function listAllTours(): Tour[] {
  return db.getAllSync<Tour>('SELECT * FROM tours WHERE ended_at IS NOT NULL ORDER BY started_at DESC');
}

export function finishTour(id: number, endedAt: number): TourStats {
  const tour = getTour(id)!;
  const points = getPoints(id);
  const stats = computeStats(points, tour.started_at, endedAt, speedKindOf(tour.sport));
  db.runSync(
    `UPDATE tours SET ended_at = ?, distance = ?, total_time = ?, moving_time = ?, ascent = ?, descent = ?,
       min_ele = ?, max_ele = ?, avg_speed = ?, max_speed = ?, line = ? WHERE id = ?`,
    endedAt, stats.distance, stats.totalTime, stats.movingTime, stats.ascent, stats.descent,
    stats.minEle, stats.maxEle, stats.avgSpeed, stats.maxSpeed, JSON.stringify(simplifyLine(points)), id,
  );
  savePeaks(id, points);
  return stats;
}

// 3: GPS-Ausreißer und Stillstand-Zittern werden herausgefiltert; 4: Max. Tempo aus geglättetem Tempo;
// 5: Tempo-Glättung je Sportart
const STATS_VERSION = '5';

/** Kennzahlen aller Touren neu berechnen, wenn sich die Berechnung geändert hat */
export function recomputeStatsIfNeeded() {
  fixGeoidHeights();
  if (getSetting('statsVersion') === STATS_VERSION) return;
  const tours = db.getAllSync<{ id: number; sport: string; started_at: number; ended_at: number }>('SELECT id, sport, started_at, ended_at FROM tours WHERE ended_at IS NOT NULL');
  for (const t of tours) {
    const s = computeStats(getPoints(t.id), t.started_at, t.ended_at, speedKindOf(t.sport));
    db.runSync(
      'UPDATE tours SET distance = ?, moving_time = ?, ascent = ?, descent = ?, min_ele = ?, max_ele = ?, avg_speed = ?, max_speed = ? WHERE id = ?',
      s.distance, s.movingTime, s.ascent, s.descent, s.minEle, s.maxEle, s.avgSpeed, s.maxSpeed, t.id,
    );
  }
  setSetting('statsVersion', STATS_VERSION);
}

/** Komplette Tour auf einmal anlegen (für den Import). Liefert null, wenn es sie schon gibt. */
export function insertFullTour(name: string, sport: string, points: TrackPoint[], source: string): number | null {
  const startedAt = points[0].t;
  const exists = db.getFirstSync<{ id: number }>('SELECT id FROM tours WHERE started_at = ?', startedAt);
  if (exists) return null;
  let id = 0;
  db.withTransactionSync(() => {
    const r = db.runSync('INSERT INTO tours (name, sport, started_at, source) VALUES (?, ?, ?, ?)', name, sport, startedAt, source);
    id = Number(r.lastInsertRowId);
    for (const p of points) {
      db.runSync(
        'INSERT INTO points (tour_id, t, lat, lon, ele, acc, speed, seg) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
        id, p.t, p.lat, p.lon, p.ele, p.acc, p.speed, p.seg,
      );
    }
  });
  finishTour(id, points[points.length - 1].t);
  return id;
}

export function setTourPlace(id: number, place: string) {
  db.runSync('UPDATE tours SET place = ? WHERE id = ?', place, id);
}

/** Ältere Touren ohne gespeicherte Vorschau-Linie nachrüsten */
export function backfillLines() {
  const rows = db.getAllSync<{ id: number }>('SELECT id FROM tours WHERE line IS NULL AND ended_at IS NOT NULL');
  for (const r of rows) {
    db.runSync('UPDATE tours SET line = ? WHERE id = ?', JSON.stringify(simplifyLine(getPoints(r.id))), r.id);
  }
}

export function toursWithoutPlace(): Tour[] {
  return db.getAllSync<Tour>('SELECT * FROM tours WHERE place IS NULL AND ended_at IS NOT NULL ORDER BY started_at DESC');
}

export function updateTourInfo(id: number, name: string, notes: string, rating: number | null, sport: string) {
  const before = getTour(id);
  db.runSync('UPDATE tours SET name = ?, notes = ?, rating = ?, sport = ? WHERE id = ?', name, notes || null, rating, sport, id);
  // Tempo-Glättung und Gipfel hängen von der Sportart ab
  if (before?.ended_at && before.sport !== sport) finishTour(id, before.ended_at);
}

/** Tour nachträglich als Fahrt führen. Ein automatisch vergebener Name („Wanderung am Morgen“) passt sich an. */
export function markAsRide(id: number) {
  const t = getTour(id);
  if (!t) return;
  const name = t.name === defaultName(t.sport, t.started_at) ? defaultName(RIDE, t.started_at) : t.name;
  updateTourInfo(id, name, t.notes ?? '', t.rating, RIDE);
}

/** Tour löschen. Sie liegt danach 30 Tage im Papierkorb, außer mit `forever`. */
export function deleteTour(id: number, forever = false) {
  db.withTransactionSync(() => {
    if (!forever) toTrash(db, 'tours', id);
    db.runSync('DELETE FROM points WHERE tour_id = ?', id);
    db.runSync('DELETE FROM matched_points WHERE tour_id = ?', id);
    db.runSync('DELETE FROM tour_dem WHERE tour_id = ?', id);
    db.runSync('DELETE FROM tour_pace WHERE tour_id = ?', id);
    db.runSync('DELETE FROM markers WHERE tour_id = ?', id);
    db.runSync('DELETE FROM tour_peaks WHERE tour_id = ?', id);
    db.runSync('DELETE FROM tour_collections WHERE tour_id = ?', id);
    db.runSync('DELETE FROM tours WHERE id = ?', id);
  });
}

/* ---------- Einstellungen ---------- */

export function getSetting(key: string): string | null {
  return db.getFirstSync<{ value: string }>('SELECT value FROM state WHERE key = ?', `setting:${key}`)?.value ?? null;
}

export function setSetting(key: string, value: string) {
  db.runSync('INSERT OR REPLACE INTO state (key, value) VALUES (?, ?)', `setting:${key}`, value);
}

/* ---------- Sicherung ---------- */

export const DB_NAME = 'touren.db';

/** Schreibt alle offenen Änderungen in die Datenbankdatei, damit sie vollständig kopiert werden kann. */
export function checkpoint() {
  db.execSync('PRAGMA wal_checkpoint(TRUNCATE);');
}

/** Übernimmt aus einer Sicherungsdatei, was hier fehlt (siehe restoreDb.ts) */
export function mergeBackup(path: string): RestoreResult {
  const result = restoreFrom(db, path);
  backfillLines();
  fixMountainIcons();
  fixGeoidHeights(); // Touren aus älteren Sicherungen
  if (result.imported > 0) setSetting('peaksVersion', '');
  backfillPeaks();
  return result;
}

/* ---------- Abgleich zwischen iPhone und PC (siehe syncDb.ts) ---------- */

export const syncStand = () => getStand(db);
/** Änderungen für die andere Seite in die leere Datei `path` schreiben */
export const syncWrite = (path: string, other: Stand) => writeDelta(db, path, other);
/** Änderungen der anderen Seite einlesen */
export const syncApply = (path: string) => {
  const result = applyDelta(db, path);
  fixMountainIcons();
  return result;
};

/* ---------- Tour zuschneiden ---------- */

/** Entfernt Punkte vor `from` und nach `to` (Zeitstempel) und berechnet die Tour neu */
export function trimTour(id: number, from: number, to: number) {
  db.withTransactionSync(() => {
    db.runSync('DELETE FROM points WHERE tour_id = ? AND (t < ? OR t > ?)', id, from, to);
    db.runSync('DELETE FROM matched_points WHERE tour_id = ? AND (t < ? OR t > ?)', id, from, to);
    db.runSync('DELETE FROM markers WHERE tour_id = ? AND (t < ? OR t > ?)', id, from, to);
    db.runSync('UPDATE tours SET started_at = ? WHERE id = ?', from, id);
  });
  finishTour(id, to);
}

/* ---------- Sammlungen ---------- */

export type Collection = { id: number; name: string; count: number };

export function listCollections(): Collection[] {
  return db.getAllSync<Collection>(
    `SELECT c.id, c.name, (SELECT COUNT(*) FROM tour_collections tc WHERE tc.collection_id = c.id) AS count
     FROM collections c ORDER BY c.name`,
  );
}

export function addCollection(name: string): number {
  return Number(db.runSync('INSERT INTO collections (name) VALUES (?)', name).lastInsertRowId);
}

export function renameCollection(id: number, name: string) {
  db.runSync('UPDATE collections SET name = ? WHERE id = ?', name, id);
}

export function deleteCollection(id: number) {
  db.withTransactionSync(() => {
    db.runSync('DELETE FROM tour_collections WHERE collection_id = ?', id);
    db.runSync('DELETE FROM collections WHERE id = ?', id);
  });
}

export function collectionsOfTour(tourId: number): number[] {
  return db.getAllSync<{ collection_id: number }>('SELECT collection_id FROM tour_collections WHERE tour_id = ?', tourId).map((r) => r.collection_id);
}

export function setTourCollections(tourId: number, ids: number[]) {
  db.withTransactionSync(() => {
    db.runSync('DELETE FROM tour_collections WHERE tour_id = ?', tourId);
    for (const cid of ids) db.runSync('INSERT OR IGNORE INTO tour_collections (tour_id, collection_id) VALUES (?, ?)', tourId, cid);
  });
}

/** Touren, die in mindestens einer dieser Sammlungen sind */
export function toursInCollections(ids: number[]): Set<number> {
  const marks = ids.map(() => '?').join(', ');
  return new Set(db.getAllSync<{ tour_id: number }>(`SELECT tour_id FROM tour_collections WHERE collection_id IN (${marks})`, ...ids).map((r) => r.tour_id));
}

/* ---------- Markierungen ---------- */

export type Marker = { id: number; tour_id: number; t: number; lat: number; lon: number; kind: string; note: string | null };

export function addMarker(m: Omit<Marker, 'id'>) {
  db.runSync('INSERT INTO markers (tour_id, t, lat, lon, kind, note) VALUES (?, ?, ?, ?, ?, ?)', m.tour_id, m.t, m.lat, m.lon, m.kind, m.note);
}

export function listMarkers(tourId: number): Marker[] {
  return db.getAllSync<Marker>('SELECT * FROM markers WHERE tour_id = ? ORDER BY t', tourId);
}

export function deleteMarker(id: number) {
  db.runSync('DELETE FROM markers WHERE id = ?', id);
}

/** Letzter gespeicherter Punkt der laufenden Tour (für Markierungen) */
export function lastPoint(tourId: number): TrackPoint | null {
  return db.getFirstSync<TrackPoint>('SELECT * FROM points WHERE tour_id = ? ORDER BY t DESC LIMIT 1', tourId);
}

/* ---------- Gipfel ---------- */

export type TourPeak = PeakVisit & { tour_id: number };
export type PeakVisitRow = TourPeak & { sport: string; tour_name: string; started_at: number };

/** Gipfel einer Tour neu ermitteln und speichern */
function savePeaks(tourId: number, points: TrackPoint[]) {
  let found: PeakVisit[] = [];
  if (getTour(tourId)?.sport !== RIDE) try {
    found = findPeaks(points);
    // Beim Aufzeichnen gemeldete Gipfel bleiben, auch wenn die an die Wege angepasste Spur etwas weiter weg liegt
    if (hasMatchedPoints(tourId)) found = mergePeaks(found, findPeaks(getRawPoints(tourId)));
  } catch {
    // Gipfel sind ein Extra, die Tour soll trotzdem gespeichert werden
  }
  db.withTransactionSync(() => {
    db.runSync('DELETE FROM tour_peaks WHERE tour_id = ?', tourId);
    for (const p of found) {
      db.runSync(
        'INSERT OR REPLACE INTO tour_peaks (tour_id, peak_id, name, ele, lat, lon, t) VALUES (?, ?, ?, ?, ?, ?, ?)',
        tourId, p.id, p.name, p.ele, p.lat, p.lon, p.t,
      );
    }
  });
}

const PEAKS_VERSION = '1';

/** Gipfel für alle Touren ermitteln, z. B. nach dem ersten Start mit Gipfeln oder nach einer Wiederherstellung */
export function backfillPeaks() {
  if (getSetting('peaksVersion') === PEAKS_VERSION) return;
  const rows = db.getAllSync<{ id: number }>('SELECT id FROM tours WHERE ended_at IS NOT NULL');
  for (const r of rows) savePeaks(r.id, getPoints(r.id));
  setSetting('peaksVersion', PEAKS_VERSION);
}

export function listTourPeaks(tourId: number): TourPeak[] {
  return db.getAllSync<TourPeak>('SELECT peak_id AS id, tour_id, name, ele, lat, lon, t FROM tour_peaks WHERE tour_id = ? ORDER BY t', tourId);
}

/** Alle Gipfelbesuche mit Sportart und Datum der Tour, neueste zuerst */
export function listPeakVisits(): PeakVisitRow[] {
  return db.getAllSync<PeakVisitRow>(
    `SELECT p.peak_id AS id, p.tour_id, p.name, p.ele, p.lat, p.lon, p.t, t.sport, t.name AS tour_name, t.started_at
       FROM tour_peaks p JOIN tours t ON t.id = p.tour_id WHERE t.ended_at IS NOT NULL AND t.sport <> ? ORDER BY p.t DESC`,
    RIDE,
  );
}

/* ---------- Geplante Touren ---------- */

export type Plan = {
  id: number;
  name: string;
  sport: string;
  created_at: number;
  /** Wegpunkte als JSON [[lon, lat], …] */
  waypoints: string;
  /** Route als JSON [[lon, lat, höhe?], …] */
  line: string;
  routed: number;
  distance: number;
  ascent: number;
  descent: number;
  duration: number;
  /** Sterne 1–5 */
  rating: number | null;
  /** 'gpx' = importiert, 'tour' = aus einer gefahrenen Tour, 'ziel' = beim Aufzeichnen eingegebenes Ziel (vorübergehend), sonst selbst geplant */
  source: string | null;
  /** Wegarten als JSON {asphalt, schotter, pfad, unbekannt} in Metern */
  ways: string | null;
  /** Von Hand gesetzt: gemacht am, 0 = offen, null = aus den Touren ermittelt (planLink.ts) */
  done: number | null;
};
export type PlanInput = Omit<Plan, 'id' | 'created_at' | 'rating' | 'source' | 'ways' | 'done'> & { source?: string | null; ways?: string | null };

export function listPlans(): Plan[] {
  // Ziele, die beim Aufzeichnen eingegeben wurden, sind nur vorübergehend und erscheinen nicht in der Liste
  return db.getAllSync<Plan>("SELECT * FROM plans WHERE source IS NOT 'ziel' ORDER BY created_at DESC");
}

export function getPlan(id: number): Plan | null {
  return db.getFirstSync<Plan>('SELECT * FROM plans WHERE id = ?', id);
}

/** Neue Planung speichern (id = null) oder vorhandene überschreiben. Liefert die id. */
export function savePlan(id: number | null, p: PlanInput): number {
  setSetting('guideRev', String(Date.now()));
  if (id) {
    db.runSync(
      'UPDATE plans SET name = ?, sport = ?, waypoints = ?, line = ?, routed = ?, distance = ?, ascent = ?, descent = ?, duration = ?, ways = ? WHERE id = ?',
      p.name, p.sport, p.waypoints, p.line, p.routed, p.distance, p.ascent, p.descent, p.duration, p.ways ?? null, id,
    );
    return id;
  }
  const r = db.runSync(
    'INSERT INTO plans (name, sport, created_at, waypoints, line, routed, distance, ascent, descent, duration, source, ways) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
    p.name, p.sport, Date.now(), p.waypoints, p.line, p.routed, p.distance, p.ascent, p.descent, p.duration, p.source ?? null, p.ways ?? null,
  );
  return Number(r.lastInsertRowId);
}

export function renamePlan(id: number, name: string) {
  db.runSync('UPDATE plans SET name = ? WHERE id = ?', name, id);
}

export function setTourWays(id: number, ways: string | null) {
  db.runSync('UPDATE tours SET ways = ? WHERE id = ?', ways, id);
}

export function setPlanDone(id: number, done: number | null) {
  db.runSync('UPDATE plans SET done = ? WHERE id = ?', done, id);
}

export function setPlanRating(id: number, rating: number | null) {
  db.runSync('UPDATE plans SET rating = ? WHERE id = ?', rating, id);
}

/** Planung löschen. Sie liegt danach 30 Tage im Papierkorb, ein vorübergehendes Ziel ist gleich weg. */
export function deletePlan(id: number) {
  db.withTransactionSync(() => {
    if (getPlan(id)?.source !== 'ziel') toTrash(db, 'plans', id);
    db.runSync('DELETE FROM plans WHERE id = ?', id);
  });
  if (getSetting('guideTour') === `p:${id}`) setSetting('guideTour', '');
}

/* ---------- Papierkorb (siehe trash.ts) ---------- */

export const trashItems = () => listTrash(db);
export const clearTrash = (uid?: string) => emptyTrash(db, uid);
/** Tour oder Planung zurückholen, liefert die neue Nummer */
export const restoreFromTrash = (uid: string) => restoreTrash(db, uid);

/* ---------- Startorte der Planungen ---------- */

export const getStartPlace = (key: string) => db.getFirstSync<{ place: string }>('SELECT place FROM start_places WHERE key = ?', key)?.place ?? null;
export const setStartPlace = (key: string, place: string) => db.runSync('INSERT OR REPLACE INTO start_places (key, place) VALUES (?, ?)', key, place);
