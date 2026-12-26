import type { Database, SqlJsStatic, SqlValue } from 'sql.js';

import { write } from '../store';

/**
 * Ersatz für expo-sqlite im Browser: SQLite läuft als sql.js im Arbeitsspeicher,
 * Änderungen werden kurz danach in den Browser-Speicher geschrieben.
 */

export type SQLiteBindValue = string | number | null | boolean | Uint8Array;
type Params = SQLiteBindValue[] | [SQLiteBindValue[]];

export const defaultDatabaseDirectory = '/datenbank';
const KEY = 'touren.db';

let SQL: SqlJsStatic;
let start: Uint8Array | undefined;
let main: Database | null = null;

/** Muss vor dem Start der App aufgerufen werden (siehe boot.ts) */
export function initSqlite(sql: SqlJsStatic, saved: Uint8Array | undefined) {
  SQL = sql;
  start = saved;
}

/** Anderen Stand für den Start nehmen, z. B. aus dem gewählten Ordner. Nur bevor die App läuft. */
export function initStart(bytes: Uint8Array) {
  start = bytes;
}

/**
 * Datenbanken vom iPhone laufen im WAL-Modus, den es im Browser nicht gibt.
 * Die zwei Bytes im Dateikopf stellen auf den normalen Modus um (die Daten sind vorher schon vollständig geschrieben).
 */
export function withoutWal(bytes: Uint8Array): Uint8Array {
  if (bytes[18] !== 2 && bytes[19] !== 2) return bytes;
  const copy = bytes.slice();
  copy[18] = 1;
  copy[19] = 1;
  return copy;
}

export function isSqlite(bytes: Uint8Array) {
  return new TextDecoder().decode(bytes.subarray(0, 15)) === 'SQLite format 3';
}

/** Weitere Datenbank öffnen, z. B. eine Sicherung. `filename` lässt sich mit ATTACH verbinden. */
export function openBytes(bytes: Uint8Array): Database & { filename: string } {
  return new SQL.Database(withoutWal(bytes)) as Database & { filename: string };
}

/** Ganze Datenbank als Datei */
export function exportMain(): Uint8Array {
  return main!.export();
}

/* ---------- Speichern ---------- */

let timer: ReturnType<typeof setTimeout> | null = null;
let failed = false;

export async function saveNow() {
  if (timer) clearTimeout(timer);
  timer = null;
  try {
    const bytes = exportMain();
    await write('daten', KEY, bytes);
    failed = false;
    savedHook(bytes);
  } catch (e) {
    if (!failed) alertSave(e);
    failed = true;
  }
}

let alertSave: (e: unknown) => void = (e) => console.warn('Speichern fehlgeschlagen', e);
export function onSaveError(fn: (e: unknown) => void) {
  alertSave = fn;
}

/** Nach jedem Speichern im Browser, z. B. um die Datei im gewählten Ordner nachzuziehen */
let savedHook: (bytes: Uint8Array) => void = () => {};
export function onSaved(fn: (bytes: Uint8Array) => void) {
  savedHook = fn;
}

function changed() {
  if (timer) clearTimeout(timer);
  timer = setTimeout(saveNow, 500);
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && timer) saveNow();
  });
  window.addEventListener('pagehide', () => {
    if (timer) saveNow();
  });
  window.addEventListener('beforeunload', (e) => {
    if (!timer) return;
    // letzte Änderung wird gerade noch geschrieben
    saveNow();
    e.preventDefault();
  });
}

/* ---------- Schnittstelle wie expo-sqlite ---------- */

const flat = (params: Params): SqlValue[] =>
  (Array.isArray(params[0]) ? (params[0] as SQLiteBindValue[]) : (params as SQLiteBindValue[])).map((v) => (typeof v === 'boolean' ? Number(v) : v ?? null));

class WebDatabase {
  private depth = 0;
  constructor(private db: Database, private onChange: () => void = changed) {}

  execSync(sql: string) {
    this.db.exec(sql);
    this.onChange();
  }

  runSync(sql: string, ...params: Params) {
    this.db.run(sql, flat(params));
    this.onChange();
    const r = this.db.exec('SELECT last_insert_rowid(), changes()')[0].values[0];
    return { lastInsertRowId: Number(r[0]), changes: Number(r[1]) };
  }

  getAllSync<T>(sql: string, ...params: Params): T[] {
    const st = this.db.prepare(sql);
    try {
      st.bind(flat(params));
      const out: T[] = [];
      while (st.step()) out.push(st.getAsObject() as T);
      return out;
    } finally {
      st.free();
    }
  }

  getFirstSync<T>(sql: string, ...params: Params): T | null {
    const st = this.db.prepare(sql);
    try {
      st.bind(flat(params));
      return st.step() ? (st.getAsObject() as T) : null;
    } finally {
      st.free();
    }
  }

  withTransactionSync(fn: () => void) {
    if (this.depth > 0) return fn();
    this.depth++;
    this.db.run('BEGIN');
    try {
      fn();
      this.db.run('COMMIT');
    } catch (e) {
      this.db.run('ROLLBACK');
      throw e;
    } finally {
      this.depth--;
      this.onChange();
    }
  }
}

export function openDatabaseSync(_name: string) {
  main = start ? openBytes(start) : new SQL.Database();
  start = undefined;
  return new WebDatabase(main);
}

/** Andere Datenbank mit derselben Schnittstelle, ohne dass Änderungen daran gespeichert werden */
export const wrap = (db: Database) => new WebDatabase(db, () => {});
