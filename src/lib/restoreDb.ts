import type { SQLiteDatabase } from 'expo-sqlite';

/**
 * Sicherungsdatei einlesen. Übernommen wird nur, was fehlt, Vorhandenes bleibt unverändert.
 * Ist noch keine Tour und keine Planung gespeichert (z. B. nach einer Neuinstallation), gelten auch
 * die Einstellungen und Sportarten aus der Sicherung.
 *
 * Ältere Sicherungen haben manche Tabellen und Spalten noch nicht, deshalb wird vorher nachgesehen.
 */

type Db = Pick<SQLiteDatabase, 'execSync' | 'runSync' | 'getAllSync' | 'getFirstSync' | 'withTransactionSync'>;

export type RestoreResult = { imported: number; skipped: number; plans: number; collections: number; settings: number };

/** Gehört zum jeweiligen Gerät oder verweist auf Einträge, die hier eine andere Nummer haben */
const SKIP_SETTINGS = ['lastBackup', 'statsVersion', 'peaksVersion', 'guideTour', 'guideBack', 'guideRev', 'navState', 'recExtra', 'syncAddress'];
/** Was zu einer Tour gehört. Gipfel werden danach neu ermittelt. */
const CHILDREN = ['points', 'matched_points', 'markers', 'tour_dem'];

export function restoreFrom(db: Db, path: string): RestoreResult {
  const result: RestoreResult = { imported: 0, skipped: 0, plans: 0, collections: 0, settings: 0 };
  db.execSync(`ATTACH DATABASE '${path.replace(/'/g, "''")}' AS backup`);
  try {
    if (!columns(db, 'backup', 'tours').length) throw new Error('keine Touren enthalten');
    db.withTransactionSync(() => {
      const empty = !db.getFirstSync('SELECT 1 FROM main.tours') && !db.getFirstSync('SELECT 1 FROM main.plans');
      restoreSports(db, empty);
      restoreSettings(db, empty, result);
      const collections = restoreCollections(db, result);
      restoreTours(db, collections, result);
      restorePlans(db, result);
    });
  } finally {
    db.execSync('DETACH DATABASE backup');
  }
  return result;
}

/** Spalten einer Tabelle, leer = Tabelle gibt es nicht */
function columns(db: Db, schema: 'main' | 'backup', table: string) {
  return db.getAllSync<{ name: string }>(`SELECT name FROM pragma_table_info('${table}', '${schema}')`).map((c) => c.name);
}

/** Spalten, die es hier und in der Sicherung gibt */
function shared(db: Db, table: string, skip: string[]) {
  const there = new Set(columns(db, 'backup', table));
  return columns(db, 'main', table).filter((c) => there.has(c) && !skip.includes(c));
}

const list = (cols: string[]) => cols.map((c) => `"${c}"`).join(', ');

/**
 * Kennung für den Abgleich mit dem PC aus der Sicherung behalten, sonst gäbe es den Eintrag danach doppelt.
 * Der Zeitpunkt der Änderung bleibt „jetzt“: Zurückgeholtes soll der nächste Abgleich nicht wieder löschen.
 */
function keepUid(db: Db, table: 'tours' | 'plans' | 'collections', id: number, uid: string | null | undefined) {
  if (!uid || db.getFirstSync(`SELECT 1 FROM main.${table} WHERE uid = ?`, uid)) return;
  db.runSync(`UPDATE main.${table} SET uid = ? WHERE id = ?`, uid, id);
  db.runSync('DELETE FROM main.deleted WHERE uid = ?', uid);
}

function restoreSports(db: Db, empty: boolean) {
  const cols = list(shared(db, 'sports', ['changed_at']));
  if (!cols) return;
  db.execSync(`INSERT OR IGNORE INTO main.sports (${cols}) SELECT ${cols} FROM backup.sports`);
  if (!empty) return;
  // Umbenannte, sortierte und entfernte Standard-Sportarten
  for (const s of db.getAllSync<{ id: string; name: string; icon: string; sort: number; hidden: number }>('SELECT id, name, icon, sort, hidden FROM backup.sports')) {
    db.runSync('UPDATE main.sports SET name = ?, icon = ?, sort = ?, hidden = ? WHERE id = ?', s.name, s.icon, s.sort, s.hidden, s.id);
  }
}

function restoreSettings(db: Db, empty: boolean, result: RestoreResult) {
  if (!columns(db, 'backup', 'state').length) return;
  for (const s of db.getAllSync<{ key: string; value: string | null }>("SELECT key, value FROM backup.state WHERE key LIKE 'setting:%' OR key = 'lastSport'")) {
    if (s.value == null || SKIP_SETTINGS.includes(s.key.replace('setting:', ''))) continue;
    // Das eigene Foto ist eine Datei auf dem iPhone und steckt nicht in der Sicherung
    if (s.key === 'setting:profileAvatar' && s.value.startsWith('file:')) continue;
    if (!empty && db.getFirstSync('SELECT 1 FROM main.state WHERE key = ?', s.key)) continue;
    db.runSync('INSERT OR REPLACE INTO main.state (key, value) VALUES (?, ?)', s.key, s.value);
    result.settings++;
  }
}

/** Liefert zu jeder Sammlung der Sicherung die Nummer hier und ob sie gerade neu angelegt wurde */
function restoreCollections(db: Db, result: RestoreResult) {
  const map = new Map<number, { id: number; added: boolean }>();
  const cols = columns(db, 'backup', 'collections');
  if (!cols.length || !columns(db, 'backup', 'tour_collections').length) return map;
  for (const c of db.getAllSync<{ id: number; name: string; uid?: string | null }>('SELECT * FROM backup.collections')) {
    const mine =
      (c.uid ? db.getFirstSync<{ id: number }>('SELECT id FROM main.collections WHERE uid = ?', c.uid) : null) ??
      db.getFirstSync<{ id: number }>('SELECT id FROM main.collections WHERE name = ?', c.name);
    if (mine) {
      map.set(c.id, { id: mine.id, added: false });
      continue;
    }
    const id = Number(db.runSync('INSERT INTO main.collections (name) VALUES (?)', c.name).lastInsertRowId);
    keepUid(db, 'collections', id, c.uid);
    map.set(c.id, { id, added: true });
    result.collections++;
  }
  return map;
}

function restoreTours(db: Db, collections: Map<number, { id: number; added: boolean }>, result: RestoreResult) {
  const cols = list(shared(db, 'tours', ['id', 'uid', 'changed_at']));
  const children = CHILDREN.map((table) => ({ table, cols: list(shared(db, table, ['id', 'tour_id'])) })).filter((x) => x.cols);
  for (const t of db.getAllSync<{ id: number; started_at: number; uid?: string | null }>('SELECT * FROM backup.tours WHERE ended_at IS NOT NULL')) {
    const mine = db.getFirstSync<{ id: number }>('SELECT id FROM main.tours WHERE started_at = ?', t.started_at);
    let id = mine?.id ?? 0;
    if (mine) {
      result.skipped++;
    } else {
      id = Number(db.runSync(`INSERT INTO main.tours (${cols}) SELECT ${cols} FROM backup.tours WHERE id = ?`, t.id).lastInsertRowId);
      keepUid(db, 'tours', id, t.uid);
      for (const x of children) db.runSync(`INSERT INTO main.${x.table} (tour_id, ${x.cols}) SELECT ?, ${x.cols} FROM backup.${x.table} WHERE tour_id = ?`, id, t.id);
      result.imported++;
    }
    if (!collections.size) continue;
    for (const { collection_id } of db.getAllSync<{ collection_id: number }>('SELECT collection_id FROM backup.tour_collections WHERE tour_id = ?', t.id)) {
      const col = collections.get(collection_id);
      // Vorhandene Tour in vorhandener Sammlung: Hast du sie dort herausgenommen, bleibt das so
      if (col && (!mine || col.added)) db.runSync('INSERT OR IGNORE INTO main.tour_collections (tour_id, collection_id) VALUES (?, ?)', id, col.id);
    }
  }
}

function restorePlans(db: Db, result: RestoreResult) {
  const cols = list(shared(db, 'plans', ['id', 'uid', 'changed_at']));
  if (!cols) return;
  for (const p of db.getAllSync<{ id: number; created_at: number; source?: string | null; uid?: string | null }>('SELECT * FROM backup.plans')) {
    if (p.source === 'ziel' || db.getFirstSync('SELECT 1 FROM main.plans WHERE created_at = ?', p.created_at)) continue;
    const id = Number(db.runSync(`INSERT INTO main.plans (${cols}) SELECT ${cols} FROM backup.plans WHERE id = ?`, p.id).lastInsertRowId);
    keepUid(db, 'plans', id, p.uid);
    result.plans++;
  }
}
