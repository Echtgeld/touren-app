import type { SQLiteDatabase } from 'expo-sqlite';

import { toTrash } from './trash';

/**
 * Abgleich zwischen iPhone und PC auf Ebene der Datenbank. Läuft auf beiden Seiten gleich.
 *
 * Jede Tour, Planung, Sammlung und Sportart hat eine Kennung (uid), die auf beiden Geräten gleich ist,
 * und den Zeitpunkt der letzten Änderung durch dich (changed_at). Trigger halten beides aktuell,
 * deshalb muss der übrige Code nichts davon wissen. Gelöschtes wird in „deleted“ gemerkt.
 * Beim Abgleich gewinnt je Eintrag die neuere Änderung.
 *
 * Übertragen wird eine kleine Datenbank nur mit den Einträgen, die der anderen Seite fehlen
 * oder die dort älter sind (writeDelta), eingelesen mit applyDelta.
 */

type Db = Pick<SQLiteDatabase, 'execSync' | 'runSync' | 'getAllSync' | 'getFirstSync' | 'withTransactionSync'>;

export const SYNC_VERSION = 1;

/** Was eine Seite hat: Kennung → letzte Änderung */
export type Stand = { version: number; tours: Record<string, number>; deleted: Record<string, number> };
export type SyncResult = { added: number; updated: number; removed: number };

const NOW = "CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)";
/** Einstellungen, die auf beiden Geräten gleich sein sollen. Alles andere bleibt je Gerät. */
const SETTINGS = ['setting:profileName', 'setting:profileAvatar', 'setting:goalYear', 'setting:goalWeek', 'setting:homePlace', 'setting:def:sameRoute', 'setting:def:sameWay', 'setting:def:sameEnds', 'setting:def:sameLength', 'setting:def:peakNames', 'setting:def:peakRange', 'setting:notDouble'];
const SETTING_LIST = SETTINGS.map((s) => `'${s}'`).join(', ');
const CHILDREN = ['points', 'matched_points', 'markers', 'tour_peaks', 'tour_dem'];

/* ---------- Kennungen und Zeitpunkte ---------- */

export function setupSync(db: Db) {
  const columns = (table: string) => db.getAllSync<{ name: string }>(`SELECT name FROM pragma_table_info('${table}')`).map((c) => c.name);
  for (const table of ['tours', 'plans', 'collections', 'sports']) {
    const cols = columns(table);
    if (table !== 'sports' && !cols.includes('uid')) db.execSync(`ALTER TABLE ${table} ADD COLUMN uid TEXT`);
    if (!cols.includes('changed_at')) db.execSync(`ALTER TABLE ${table} ADD COLUMN changed_at INTEGER NOT NULL DEFAULT 0`);
  }
  db.execSync(`
    CREATE TABLE IF NOT EXISTS deleted (uid TEXT PRIMARY KEY, at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS state_changed (key TEXT PRIMARY KEY, at INTEGER NOT NULL);
    UPDATE tours SET uid = 't' || started_at WHERE uid IS NULL;
    UPDATE plans SET uid = 'p' || created_at WHERE uid IS NULL;
    UPDATE collections SET uid = 'c' || name WHERE uid IS NULL;
    INSERT OR IGNORE INTO state_changed SELECT key, 0 FROM state WHERE key IN (${SETTING_LIST});
  `);

  // Neue Einträge: Kennung aus Start- bzw. Anlagezeit, damit dieselbe Tour auf beiden Geräten dieselbe Kennung bekommt
  const created = (table: string, prefix: string, from: string) => `
    CREATE TRIGGER IF NOT EXISTS sync_${table}_neu AFTER INSERT ON ${table} WHEN NEW.uid IS NULL BEGIN
      UPDATE ${table} SET changed_at = ${NOW}, uid = '${prefix}' || NEW.${from} ||
        CASE WHEN EXISTS (SELECT 1 FROM ${table} WHERE uid = '${prefix}' || NEW.${from}) THEN '-' || lower(hex(randomblob(4))) ELSE '' END
        WHERE id = NEW.id;
      DELETE FROM deleted WHERE uid = (SELECT uid FROM ${table} WHERE id = NEW.id);
    END;`;
  const edited = (table: string, cols: string) => `
    CREATE TRIGGER IF NOT EXISTS sync_${table}_geaendert AFTER UPDATE OF ${cols} ON ${table} BEGIN
      UPDATE ${table} SET changed_at = ${NOW} WHERE id = NEW.id;
    END;`;
  const removed = (table: string) => `
    CREATE TRIGGER IF NOT EXISTS sync_${table}_weg AFTER DELETE ON ${table} WHEN OLD.uid IS NOT NULL BEGIN
      INSERT OR REPLACE INTO deleted (uid, at) VALUES (OLD.uid, ${NOW});
    END;`;
  const touchesTour = (table: string, event: 'INSERT' | 'DELETE') => `
    CREATE TRIGGER IF NOT EXISTS sync_${table}_${event.toLowerCase()} AFTER ${event} ON ${table} BEGIN
      UPDATE tours SET changed_at = ${NOW} WHERE id = ${event === 'INSERT' ? 'NEW' : 'OLD'}.tour_id;
    END;`;
  const setting = (event: 'INSERT' | 'UPDATE') => `
    CREATE TRIGGER IF NOT EXISTS sync_state_${event.toLowerCase()} AFTER ${event} ON state WHEN NEW.key IN (${SETTING_LIST}) BEGIN
      INSERT OR REPLACE INTO state_changed (key, at) VALUES (NEW.key, ${NOW});
    END;`;
  // Die Liste der Einstellungen steht fest im Auslöser: neu anlegen, falls sie sich mit einer neuen Version ändert
  // (bei den Planungen kam die Spalte „done“ dazu)
  db.execSync('DROP TRIGGER IF EXISTS sync_state_insert; DROP TRIGGER IF EXISTS sync_state_update; DROP TRIGGER IF EXISTS sync_plans_geaendert;');
  db.execSync(
    created('tours', 't', 'started_at') + created('plans', 'p', 'created_at') + created('collections', 'c', 'name') +
    // Berechnete Werte (Distanz, Ort …) zählen nicht als Änderung. „started_at“ wird nur beim Zuschneiden gesetzt.
    edited('tours', 'name, notes, rating, sport, started_at, ways') +
    edited('plans', 'name, sport, waypoints, line, routed, rating, ways, done') +
    edited('collections', 'name') + edited('sports', 'name, icon, sort, hidden') +
    `CREATE TRIGGER IF NOT EXISTS sync_sports_neu AFTER INSERT ON sports WHEN NEW.changed_at = 0 BEGIN
      UPDATE sports SET changed_at = ${NOW} WHERE id = NEW.id;
    END;` +
    removed('tours') + removed('plans') + removed('collections') +
    touchesTour('markers', 'INSERT') + touchesTour('markers', 'DELETE') +
    touchesTour('tour_collections', 'INSERT') + touchesTour('tour_collections', 'DELETE') +
    setting('INSERT') + setting('UPDATE'),
  );
}

/** Änderung vermerken, die kein Trigger sieht (z. B. Spur angepasst) */
export function touchTour(db: Db, id: number) {
  db.runSync(`UPDATE tours SET changed_at = ${NOW} WHERE id = ?`, id);
}

/* ---------- Übertragen ---------- */

export function getStand(db: Db): Stand {
  const tours: Record<string, number> = {};
  for (const r of db.getAllSync<{ uid: string; changed_at: number }>('SELECT uid, changed_at FROM tours WHERE ended_at IS NOT NULL')) tours[r.uid] = r.changed_at;
  const deleted: Record<string, number> = {};
  for (const r of db.getAllSync<{ uid: string; at: number }>('SELECT uid, at FROM deleted')) deleted[r.uid] = r.at;
  return { version: SYNC_VERSION, tours, deleted };
}

const quote = (path: string) => path.replace(/'/g, "''");

/** Schreibt alles, was `other` fehlt oder dort älter ist, in die leere Datenbankdatei `path`. Liefert die Anzahl der Touren. */
export function writeDelta(db: Db, path: string, other: Stand): number {
  const need = db
    .getAllSync<{ id: number; uid: string; changed_at: number }>('SELECT id, uid, changed_at FROM tours WHERE ended_at IS NOT NULL')
    .filter((t) => !(other.tours[t.uid] >= t.changed_at) && !(other.deleted[t.uid] >= t.changed_at));
  db.execSync(`ATTACH DATABASE '${quote(path)}' AS aus`);
  try {
    db.withTransactionSync(() => {
      db.execSync('CREATE TABLE aus.auswahl (id INTEGER PRIMARY KEY)');
      for (const t of need) db.runSync('INSERT INTO aus.auswahl (id) VALUES (?)', t.id);
      db.execSync(`
        CREATE TABLE aus.info AS SELECT ${SYNC_VERSION} AS version;
        CREATE TABLE aus.tours AS SELECT * FROM main.tours WHERE id IN (SELECT id FROM aus.auswahl);
        CREATE TABLE aus.plans AS SELECT * FROM main.plans WHERE source IS NOT 'ziel';
        CREATE TABLE aus.sports AS SELECT * FROM main.sports;
        CREATE TABLE aus.collections AS SELECT * FROM main.collections;
        CREATE TABLE aus.tour_collections AS SELECT tour_id, c.uid AS uid FROM main.tour_collections JOIN main.collections c ON c.id = collection_id
          WHERE tour_id IN (SELECT id FROM aus.auswahl);
        CREATE TABLE aus.deleted AS SELECT * FROM main.deleted;
        CREATE TABLE aus.state AS SELECT s.key, s.value, c.at FROM main.state s JOIN main.state_changed c ON c.key = s.key
          WHERE NOT (s.key = 'setting:profileAvatar' AND s.value LIKE 'file:%');
      `);
      for (const t of CHILDREN) db.execSync(`CREATE TABLE aus.${t} AS SELECT * FROM main.${t} WHERE tour_id IN (SELECT id FROM aus.auswahl); CREATE INDEX aus.idx_${t} ON ${t} (tour_id);`);
    });
  } finally {
    db.execSync('DETACH DATABASE aus');
  }
  return need.length;
}

/** Änderungen der anderen Seite übernehmen. Entweder alles oder, bei einem Fehler, nichts. */
export function applyDelta(db: Db, path: string): SyncResult {
  const result: SyncResult = { added: 0, updated: 0, removed: 0 };
  db.execSync(`ATTACH DATABASE '${quote(path)}' AS neu`);
  try {
    const info = db.getFirstSync<{ version: number }>('SELECT version FROM neu.info');
    if (info?.version !== SYNC_VERSION) throw new Error('Andere Version der App');
    db.withTransactionSync(() => {
      mergeSports(db);
      mergeSettings(db);
      mergeDeleted(db, result);
      mergeRows(db, 'collections', null);
      mergeRows(db, 'plans', null);
      mergeRows(db, 'tours', result);
    });
  } finally {
    db.execSync('DETACH DATABASE neu');
  }
  return result;
}

/** Spalten, die beide Seiten kennen */
function shared(db: Db, table: string, skip: string[]) {
  const names = (schema: string) => db.getAllSync<{ name: string }>(`SELECT name FROM pragma_table_info('${table}', '${schema}')`).map((c) => c.name);
  const there = new Set(names('neu'));
  return names('main').filter((c) => there.has(c) && !skip.includes(c));
}

function mergeSports(db: Db) {
  db.execSync(`
    INSERT INTO sports (id, name, icon, sort, hidden, changed_at) SELECT id, name, icon, sort, hidden, changed_at FROM neu.sports n WHERE NOT EXISTS (SELECT 1 FROM sports WHERE id = n.id);
  `);
  for (const s of db.getAllSync<{ id: string; name: string; icon: string; sort: number; hidden: number; changed_at: number }>(
    'SELECT n.* FROM neu.sports n JOIN main.sports m ON m.id = n.id WHERE n.changed_at > m.changed_at',
  )) {
    db.runSync('UPDATE sports SET name = ?, icon = ?, sort = ?, hidden = ? WHERE id = ?', s.name, s.icon, s.sort, s.hidden, s.id);
    db.runSync('UPDATE sports SET changed_at = ? WHERE id = ?', s.changed_at, s.id);
  }
}

function mergeSettings(db: Db) {
  for (const s of db.getAllSync<{ key: string; value: string; at: number }>(
    `SELECT n.* FROM neu.state n LEFT JOIN main.state_changed m ON m.key = n.key WHERE n.key IN (${SETTING_LIST}) AND (m.at IS NULL OR n.at > m.at)`,
  )) {
    db.runSync('INSERT OR REPLACE INTO state (key, value) VALUES (?, ?)', s.key, s.value);
    db.runSync('INSERT OR REPLACE INTO state_changed (key, at) VALUES (?, ?)', s.key, s.at);
  }
}

function clearTour(db: Db, id: number) {
  for (const t of [...CHILDREN, 'tour_collections']) db.runSync(`DELETE FROM ${t} WHERE tour_id = ?`, id);
}

function mergeDeleted(db: Db, result: SyncResult) {
  for (const d of db.getAllSync<{ uid: string; at: number }>('SELECT * FROM neu.deleted')) {
    let kept = false;
    for (const table of ['tours', 'plans', 'collections'] as const) {
      const row = db.getFirstSync<{ id: number; changed_at: number }>(`SELECT id, changed_at FROM ${table} WHERE uid = ?`, d.uid);
      if (!row) continue;
      if (row.changed_at > d.at) {
        kept = true; // nach dem Löschen hier noch geändert: behalten
        continue;
      }
      if (table !== 'collections') toTrash(db, table, row.id);
      if (table === 'tours') {
        clearTour(db, row.id);
        result.removed++;
      }
      if (table === 'collections') db.runSync('DELETE FROM tour_collections WHERE collection_id = ?', row.id);
      db.runSync(`DELETE FROM ${table} WHERE id = ?`, row.id);
    }
    if (!kept) db.runSync('INSERT INTO main.deleted (uid, at) VALUES (?, ?) ON CONFLICT (uid) DO UPDATE SET at = excluded.at', d.uid, d.at);
  }
}

function mergeRows(db: Db, table: 'tours' | 'plans' | 'collections', result: SyncResult | null) {
  const cols = shared(db, table, ['id', 'changed_at']);
  const names = cols.map((c) => `"${c}"`).join(', ');
  for (const n of db.getAllSync<{ id: number; uid: string; changed_at: number }>(`SELECT id, uid, changed_at FROM neu.${table}`)) {
    const gone = db.getFirstSync<{ at: number }>('SELECT at FROM main.deleted WHERE uid = ?', n.uid);
    if (gone && gone.at >= n.changed_at) continue;
    const mine = db.getFirstSync<{ id: number; changed_at: number }>(`SELECT id, changed_at FROM main.${table} WHERE uid = ?`, n.uid);
    if (mine && mine.changed_at >= n.changed_at) continue;
    let id = mine?.id ?? 0;
    if (mine) {
      db.runSync(`UPDATE main.${table} SET (${names}) = (SELECT ${names} FROM neu.${table} WHERE id = ?) WHERE id = ?`, n.id, id);
      if (result) result.updated++;
    } else {
      id = Number(db.runSync(`INSERT INTO main.${table} (${names}) SELECT ${names} FROM neu.${table} WHERE id = ?`, n.id).lastInsertRowId);
      db.runSync('DELETE FROM main.deleted WHERE uid = ?', n.uid);
      if (result) result.added++;
    }
    if (table === 'tours') {
      clearTour(db, id);
      for (const t of CHILDREN) {
        const child = shared(db, t, ['id', 'tour_id']).map((c) => `"${c}"`).join(', ');
        db.runSync(`INSERT INTO main.${t} (tour_id, ${child}) SELECT ?, ${child} FROM neu.${t} WHERE tour_id = ?`, id, n.id);
      }
      db.runSync(
        'INSERT OR IGNORE INTO main.tour_collections (tour_id, collection_id) SELECT ?, c.id FROM neu.tour_collections x JOIN main.collections c ON c.uid = x.uid WHERE x.tour_id = ?',
        id, n.id,
      );
    }
    // zuletzt, weil die Trigger den Zeitpunkt beim Schreiben auf „jetzt“ gesetzt haben
    db.runSync(`UPDATE main.${table} SET changed_at = ? WHERE id = ?`, n.changed_at, id);
  }
}
