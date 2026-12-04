import * as SQLite from 'expo-sqlite';

import { computeStats, type TourStats, type TrackPoint } from './geo';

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
  CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, value TEXT);
`);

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
  const r = db.runSync('INSERT INTO tours (name, sport, started_at) VALUES (?, ?, ?)', name, sport, startedAt);
  return Number(r.lastInsertRowId);
}

function defaultName(sport: string, t: number) {
  const h = new Date(t).getHours();
  const tageszeit = h < 11 ? 'Morgen' : h < 14 ? 'Mittag' : h < 18 ? 'Nachmittag' : 'Abend';
  const art = { wandern: 'Wanderung', rad: 'Radtour', mtb: 'MTB-Tour', laufen: 'Lauf' }[sport] ?? 'Tour';
  return `${art} am ${tageszeit}`;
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

export function getPoints(tourId: number): TrackPoint[] {
  return db.getAllSync<TrackPoint>(
    'SELECT t, lat, lon, ele, acc, speed, seg FROM points WHERE tour_id = ? ORDER BY t',
    tourId,
  );
}

export function getTour(id: number): Tour | null {
  return db.getFirstSync<Tour>('SELECT * FROM tours WHERE id = ?', id);
}

export function listTours(): Tour[] {
  return db.getAllSync<Tour>('SELECT * FROM tours WHERE ended_at IS NOT NULL ORDER BY started_at DESC');
}

export function finishTour(id: number, endedAt: number): TourStats {
  const tour = getTour(id)!;
  const stats = computeStats(getPoints(id), tour.started_at, endedAt);
  db.runSync(
    `UPDATE tours SET ended_at = ?, distance = ?, total_time = ?, moving_time = ?, ascent = ?, descent = ?,
       min_ele = ?, max_ele = ?, avg_speed = ?, max_speed = ? WHERE id = ?`,
    endedAt, stats.distance, stats.totalTime, stats.movingTime, stats.ascent, stats.descent,
    stats.minEle, stats.maxEle, stats.avgSpeed, stats.maxSpeed, id,
  );
  return stats;
}

export function renameTour(id: number, name: string) {
  db.runSync('UPDATE tours SET name = ? WHERE id = ?', name, id);
}

export function deleteTour(id: number) {
  db.withTransactionSync(() => {
    db.runSync('DELETE FROM points WHERE tour_id = ?', id);
    db.runSync('DELETE FROM tours WHERE id = ?', id);
  });
}
