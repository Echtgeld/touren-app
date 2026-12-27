import type { SQLiteDatabase } from 'expo-sqlite';

/**
 * Papierkorb: Gelöschte Touren und Planungen bleiben 30 Tage wiederherstellbar, auf jedem Gerät für sich.
 * Jede liegt vollständig als ein JSON-Text in der Tabelle „trash“. So tauchen sie nirgends sonst auf,
 * weder in Listen und Statistik noch beim Abgleich.
 */

type Db = Pick<SQLiteDatabase, 'execSync' | 'runSync' | 'getAllSync' | 'getFirstSync' | 'withTransactionSync'>;
type Row = Record<string, string | number | null>;
type TrashTable = 'tours' | 'plans';

export const TRASH_DAYS = 30;
const DAY = 86_400_000;
/** Was zu einer Tour gehört. Das eigene Tempo (tour_pace) wird bei Bedarf neu berechnet. */
const CHILDREN = ['points', 'matched_points', 'markers', 'tour_peaks', 'tour_dem'];

/** `date`: Start der Tour bzw. Anlage der Planung, `at`: gelöscht am */
export type TrashItem = { uid: string; kind: TrashTable; name: string; sport: string; date: number; distance: number; line: string | null; at: number };

export function setupTrash(db: Db) {
  db.execSync(`CREATE TABLE IF NOT EXISTS trash (
    uid TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, sport TEXT NOT NULL,
    date INTEGER NOT NULL, distance REAL NOT NULL DEFAULT 0, line TEXT, at INTEGER NOT NULL, data TEXT NOT NULL
  )`);
  db.runSync('DELETE FROM trash WHERE at < ?', Date.now() - TRASH_DAYS * DAY);
}

/** Kopie in den Papierkorb legen. Löschen muss der Aufrufer selbst. */
export function toTrash(db: Db, kind: TrashTable, id: number) {
  const row = db.getFirstSync<Row>(`SELECT * FROM ${kind} WHERE id = ?`, id);
  if (!row?.uid) return;
  const children: Record<string, { cols: string[]; rows: (string | number | null)[][] }> = {};
  let collections: string[] = [];
  if (kind === 'tours') {
    for (const t of CHILDREN) {
      const rows = db.getAllSync<Row>(`SELECT * FROM ${t} WHERE tour_id = ?`, id);
      if (!rows.length) continue;
      const cols = Object.keys(rows[0]).filter((c) => c !== 'tour_id' && !(t === 'markers' && c === 'id'));
      children[t] = { cols, rows: rows.map((r) => cols.map((c) => r[c])) };
    }
    collections = db
      .getAllSync<{ uid: string }>('SELECT c.uid FROM tour_collections x JOIN collections c ON c.id = x.collection_id WHERE x.tour_id = ?', id)
      .map((c) => c.uid);
  }
  db.runSync(
    'INSERT OR REPLACE INTO trash (uid, kind, name, sport, date, distance, line, at, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    row.uid, kind, row.name, row.sport, kind === 'tours' ? row.started_at : row.created_at, row.distance ?? 0, row.line, Date.now(),
    JSON.stringify({ row, children, collections }),
  );
}

/** Inhalt, zuletzt Gelöschtes zuerst. Was inzwischen wieder da ist (Import, Abgleich, Sicherung), fehlt hier. */
export function listTrash(db: Db): TrashItem[] {
  return db.getAllSync<TrashItem>(
    `SELECT uid, kind, name, sport, date, distance, line, at FROM trash
     WHERE uid NOT IN (SELECT uid FROM tours WHERE uid IS NOT NULL) AND uid NOT IN (SELECT uid FROM plans WHERE uid IS NOT NULL) ORDER BY at DESC`,
  );
}

const columns = (db: Db, table: string) => new Set(db.getAllSync<{ name: string }>(`SELECT name FROM pragma_table_info('${table}')`).map((c) => c.name));

/** Zurückholen. Liefert die neue Nummer, null = gibt es schon wieder oder nicht mehr im Papierkorb. */
export function restoreTrash(db: Db, uid: string): number | null {
  const item = db.getFirstSync<{ kind: TrashTable; data: string }>('SELECT kind, data FROM trash WHERE uid = ?', uid);
  if (!item) return null;
  const { kind } = item;
  let id: number | null = null;
  db.withTransactionSync(() => {
    db.runSync('DELETE FROM trash WHERE uid = ?', uid);
    if (db.getFirstSync(`SELECT 1 FROM ${kind} WHERE uid = ?`, uid)) return;
    const { row, children, collections } = JSON.parse(item.data) as { row: Row; children: Record<string, { cols: string[]; rows: (string | number | null)[][] }>; collections: string[] };
    const add = (table: string, names: string[], values: (string | number | null)[]) =>
      Number(db.runSync(`INSERT INTO ${table} (${names.map((n) => `"${n}"`).join(', ')}) VALUES (${names.map(() => '?').join(', ')})`, ...values).lastInsertRowId);
    const known = columns(db, kind);
    const names = Object.keys(row).filter((c) => c !== 'id' && c !== 'changed_at' && known.has(c));
    id = add(kind, names, names.map((n) => row[n]));
    for (const [table, { cols, rows }] of Object.entries(children)) for (const r of rows) add(table, ['tour_id', ...cols], [id, ...r]);
    for (const c of collections) db.runSync('INSERT OR IGNORE INTO tour_collections (tour_id, collection_id) SELECT ?, id FROM collections WHERE uid = ?', id, c);
    // Gilt als gerade geändert, sonst löscht der nächste Abgleich den Eintrag wieder
    db.runSync('DELETE FROM deleted WHERE uid = ?', uid);
    db.runSync(`UPDATE ${kind} SET changed_at = ? WHERE id = ?`, Date.now(), id);
  });
  return id;
}

/** Endgültig löschen, ohne `uid` alles */
export function emptyTrash(db: Db, uid?: string) {
  if (uid) db.runSync('DELETE FROM trash WHERE uid = ?', uid);
  else db.runSync('DELETE FROM trash');
}
