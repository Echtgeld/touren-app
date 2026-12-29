import type { Database } from 'sql.js';
import { Alert } from 'react-native';

import { exportMain, initStart, isSqlite, onSaved, openBytes, saveNow, withoutWal, wrap } from './shims/sqlite';
import { read, remove, write } from './store';

/**
 * Touren zusätzlich als Datei in einem Ordner, den man am PC selbst wählt (Chrome und Edge).
 *
 * Gearbeitet wird weiter mit der Kopie im Browser. Nach jeder Änderung wird die Datei im Ordner nachgezogen.
 * Hat sich die Datei von außen geändert (anderer PC, anderer Browser), werden beide Stände zusammengeführt,
 * je Eintrag gewinnt die neuere Änderung (wie beim Abgleich mit dem iPhone). So geht auf keiner Seite etwas verloren.
 *
 * Bei einer Seite auf file:// merkt sich Chromium den Ordner, aber nicht die Erlaubnis. Deshalb fragt Summit
 * bei jedem Start einmal nach.
 */

export const FOLDER_FILE = 'Summit-Touren.db';

type Permission = { mode: 'readwrite' };
type FolderHandle = FileSystemDirectoryHandle & {
  queryPermission(o: Permission): Promise<PermissionState>;
  requestPermission(o: Permission): Promise<PermissionState>;
};
type Picker = (o: { id: string; mode: 'readwrite'; startIn: string }) => Promise<FolderHandle>;
const picker = (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker;
export const FOLDER_SUPPORTED = !!picker;

/** Stand der Datei, wie Summit sie zuletzt gelesen oder geschrieben hat, und ob es hier seither Neues gibt */
type Meta = { stamp: string | null; dirty: boolean; savedAt: number | null };
export type FolderState = { status: 'aus' | 'getrennt' | 'verbunden' | 'fehler'; name: string; savedAt: number | null; error?: string };

let handle: FolderHandle | null = null;
let meta: Meta = { stamp: null, dirty: true, savedAt: null };
let state: FolderState = { status: 'aus', name: '', savedAt: null };
const listeners = new Set<() => void>();

export const getFolder = () => state;
export function subscribeFolder(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
function setStatus(status: FolderState['status'], error?: string) {
  state = { status, name: handle?.name ?? '', savedAt: meta.savedAt, error };
  listeners.forEach((l) => l());
}

const setMeta = (m: Partial<Meta>) => {
  meta = { ...meta, ...m };
  return write('daten', 'ordner-stand', meta);
};

/* ---------- Datei im Ordner ---------- */

const stampOf = (f: File) => `${f.lastModified}-${f.size}`;

/** null = noch keine Datei da. Eine leere Datei bleibt übrig, wenn das erste Schreiben abgebrochen wurde. */
async function readFile(dir: FolderHandle): Promise<File | null> {
  try {
    const f = await (await dir.getFileHandle(FOLDER_FILE)).getFile();
    return f.size ? f : null;
  } catch (e) {
    if ((e as DOMException).name === 'NotFoundError') {
      // Fehlt nur die Datei oder gleich der ganze Ordner? Beim zweiten schlägt das Auflisten fehl.
      for await (const _ of (dir as unknown as { keys(): AsyncIterable<string> }).keys()) break;
      return null;
    }
    throw e;
  }
}

/** Der Browser schreibt in eine Zwischendatei und tauscht sie erst am Ende aus, die alte Datei bleibt also bis zuletzt heil. */
async function writeFile(dir: FolderHandle, bytes: Uint8Array) {
  const file = await dir.getFileHandle(FOLDER_FILE, { create: true });
  const out = await file.createWritable();
  try {
    await out.write(bytes as Uint8Array<ArrayBuffer>);
    await out.close();
  } catch (e) {
    await out.abort().catch(() => {});
    throw e;
  }
  return stampOf(await file.getFile());
}

async function readBytes(f: File) {
  const bytes = new Uint8Array(await f.arrayBuffer());
  if (!isSqlite(bytes) || !hasTours(bytes)) throw new Error(`„${FOLDER_FILE}“ im Ordner ist keine Datei von Summit oder beschädigt. Benenne sie um oder wähle einen anderen Ordner.`);
  return bytes;
}

function withDb<T>(bytes: Uint8Array, fn: (db: Database & { filename: string }) => T): T {
  const db = openBytes(bytes);
  try {
    return fn(db);
  } finally {
    db.close();
  }
}

const hasTours = (bytes: Uint8Array) => withDb(bytes, (db) => db.exec("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'tours'").length > 0);

/** Noch keine Tour und keine Planung */
const isEmpty = (bytes: Uint8Array) =>
  !hasTours(bytes) || withDb(bytes, (db) => !db.exec('SELECT 1 FROM tours LIMIT 1').length && !db.exec('SELECT 1 FROM plans LIMIT 1').length);

/* ---------- Zusammenführen ---------- */

/** Übernimmt aus der Datei im Ordner alles, was dort neuer ist. true = hier hat sich etwas geändert. */
function merge(bytes: Uint8Array): boolean {
  // Erst hier laden: db.ts öffnet beim Laden die Datenbank
  const { syncApply, syncStand } = require('../lib/db') as typeof import('../lib/db');
  const { setupSync, writeDelta } = require('../lib/syncDb') as typeof import('../lib/syncDb');
  const before = JSON.stringify(syncStand());
  withDb(bytes, (other) =>
    withDb(new Uint8Array(), (delta) => {
      const theirs = wrap(other) as unknown as Parameters<typeof setupSync>[0];
      setupSync(theirs);
      writeDelta(theirs, delta.filename, syncStand());
      syncApply(delta.filename);
    }),
  );
  return JSON.stringify(syncStand()) !== before;
}

/* ---------- Speichern ---------- */

let latest: Uint8Array | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
/** Alles, was die Datei anfasst, läuft nacheinander */
let chain: Promise<unknown> = Promise.resolve();
function queue<T>(fn: () => Promise<T>): Promise<T> {
  const p = chain.then(fn, fn);
  chain = p.catch(() => {});
  return p;
}

async function flush() {
  if (timer) clearTimeout(timer);
  timer = null;
  const dir = handle;
  if (!dir || !latest || state.status === 'getrennt') return;
  try {
    const file = await readFile(dir);
    if (file && stampOf(file) !== meta.stamp && meta.stamp) {
      merge(await readBytes(file));
      latest = exportMain();
    }
    const bytes = latest;
    const stamp = await writeFile(dir, bytes);
    await setMeta({ stamp, dirty: latest !== bytes, savedAt: Date.now() });
    setStatus('verbunden');
  } catch (e) {
    fail(e);
  }
}

function fail(e: unknown) {
  const first = state.status !== 'fehler';
  const name = (e as DOMException).name;
  const text =
    name === 'NotAllowedError' ? 'Der Browser hat den Zugriff auf den Ordner beendet.'
    : name === 'NotFoundError' ? 'Der Ordner ist nicht mehr da. Wurde er verschoben oder umbenannt?'
    : name === 'QuotaExceededError' ? 'Auf dem Laufwerk ist kein Platz mehr.'
    : e instanceof Error ? e.message : String(e);
  setStatus('fehler', text);
  if (first) Alert.alert('Ordner nicht erreichbar', `${text}\n\nDeine Touren sind weiter im Browser gespeichert. Verbinde den Ordner in den Einstellungen unter „Ordner am PC“.`);
}

onSaved((bytes) => {
  if (!handle) return;
  latest = bytes;
  // Vermerken, dass die Datei nachgezogen werden muss, auch wenn das Fenster gleich geschlossen wird
  if (!meta.dirty) setMeta({ dirty: true }).catch(() => {});
  // Nach einem Fehler bei jeder Änderung neu versuchen, z. B. wenn OneDrive die Datei kurz gesperrt hatte
  if (state.status === 'getrennt') return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => queue(flush), document.visibilityState === 'hidden' ? 0 : 2000);
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && timer) queue(flush);
});

/* ---------- Verbinden ---------- */

/**
 * Datei im Ordner und Stand im Browser angleichen. `local` = Stand im Browser vor dem Start der App.
 * Liefert Bytes, wenn der Browser noch leer ist und der Stand aus dem Ordner ganz übernommen werden soll.
 */
async function reconcile(dir: FolderHandle, local: Uint8Array | null): Promise<{ replace?: Uint8Array; changed: boolean }> {
  const file = await readFile(dir);
  let changed = false;
  if (file && stampOf(file) !== meta.stamp) {
    const bytes = await readBytes(file);
    if (!local || isEmpty(local)) {
      await setMeta({ stamp: stampOf(file), dirty: false, savedAt: file.lastModified });
      return { replace: withoutWal(bytes), changed: true };
    }
    changed = merge(bytes);
  } else if (file && !meta.dirty) {
    return { changed };
  }
  const bytes = exportMainOpen();
  await write('daten', 'touren.db', bytes);
  const stamp = await writeFile(dir, bytes);
  await setMeta({ stamp, dirty: false, savedAt: Date.now() });
  return { changed };
}

/** Datenbank öffnen, falls die App noch nicht läuft, und als Datei ausgeben */
function exportMainOpen() {
  require('../lib/db');
  return exportMain();
}

async function allowed(dir: FolderHandle, ask: boolean) {
  const o: Permission = { mode: 'readwrite' };
  if ((await dir.queryPermission(o)) === 'granted') return true;
  return ask && (await dir.requestPermission(o)) === 'granted';
}

/** Neu gewählten Ordner übernehmen. Erst merken, wenn das Angleichen geklappt hat. */
async function connect(dir: FolderHandle, local: Uint8Array | null) {
  const same = !!handle && (await handle.isSameEntry(dir));
  const old = meta;
  if (!same) meta = { stamp: null, dirty: true, savedAt: null };
  let result: Awaited<ReturnType<typeof reconcile>>;
  try {
    result = await reconcile(dir, local);
  } catch (e) {
    meta = old;
    await setMeta({});
    throw e;
  }
  handle = dir;
  await write('daten', 'ordner', dir);
  latest = null;
  setStatus('verbunden');
  return result;
}

/** Aus den Einstellungen verbinden, während die App läuft */
async function connectRunning(dir: FolderHandle) {
  await saveNow();
  const r = await queue(() => connect(dir, exportMain()));
  if (r.replace) await write('daten', 'touren.db', r.replace);
  // Alle Seiten neu aufbauen, damit sie die Touren aus dem Ordner zeigen
  if (r.changed) window.location.reload();
}

const cancelled = (e: unknown) => (e as DOMException).name === 'AbortError';
const pick = () => picker!.call(window, { id: 'summit', mode: 'readwrite', startIn: 'documents' });

/** Ordner wählen (muss direkt auf einen Klick folgen) */
export async function chooseFolder() {
  try {
    await connectRunning(await pick());
  } catch (e) {
    if (!cancelled(e)) throw e;
  }
}

/** Gemerkten Ordner wieder verbinden (muss direkt auf einen Klick folgen) */
export async function openFolder() {
  if (!handle) return chooseFolder();
  if (!(await allowed(handle, true))) throw new Error('Der Browser darf den Ordner nicht bearbeiten. Versuche es noch einmal und klicke auf „Zulassen“.');
  await connectRunning(handle);
}

export async function forgetFolder() {
  if (timer) clearTimeout(timer);
  timer = null;
  await queue(async () => {
    handle = null;
    meta = { stamp: null, dirty: true, savedAt: null };
    await remove('daten', 'ordner');
    await remove('daten', 'ordner-stand');
  });
  setStatus('aus');
}

/** Alles im Browser durch diese Datenbank ersetzen (Sicherung laden). Danach die Seite neu laden. */
export async function replaceAll(bytes: Uint8Array) {
  if (timer) clearTimeout(timer);
  timer = null;
  await queue(async () => {
    await write('daten', 'touren.db', withoutWal(bytes));
    if (handle) await setMeta({ dirty: true });
  });
}

/* ---------- Beim Start der Seite ---------- */

/** Fragt vor dem Start der App nach dem Ordner. Jeder Fehler hier darf den Start nicht verhindern. */
export async function startFolder(saved: Uint8Array | undefined) {
  if (!FOLDER_SUPPORTED) return;
  const local = saved ?? null;
  const start = async (dir: FolderHandle) => {
    const r = await connect(dir, local);
    if (!r.replace) return;
    await write('daten', 'touren.db', r.replace);
    initStart(r.replace);
  };
  try {
    handle = (await read<FolderHandle>('daten', 'ordner')) ?? null;
    meta = (await read<Meta>('daten', 'ordner-stand')) ?? meta;
    if (handle) {
      const dir = handle;
      setStatus('getrennt');
      if (await allowed(dir, false)) return await start(dir);
      await question(
        `Ordner „${dir.name}“ öffnen`,
        'Deine Touren liegen in diesem Ordner. Klicke auf „Ordner öffnen“ und danach im Fenster des Browsers auf „Zulassen“.',
        'Ordner öffnen',
        'Diesmal ohne Ordner',
        async () => {
          if (await allowed(dir, true)) await start(dir);
        },
      );
    } else if (!(await read<boolean>('daten', 'ordner-gefragt'))) {
      await question(
        'Touren in einem Ordner ablegen',
        'Wähle einen Ordner am PC, z. B. einen neuen Ordner „Summit“ in „Dokumente“. Summit legt deine Touren dort ab und hält sie aktuell.\n\nDen Ordner „Dokumente“ selbst lässt der Browser nicht zu, es muss ein Ordner darin sein.',
        'Ordner wählen',
        'Später (in den Einstellungen)',
        async () => {
          await start(await pick());
        },
      );
      await write('daten', 'ordner-gefragt', true);
    }
  } catch (e) {
    if (cancelled(e)) return;
    if (handle) fail(e);
    else Alert.alert('Ordner nicht nutzbar', String(e instanceof Error ? e.message : e));
  }
}

function question(title: string, text: string, yes: string, no: string, onYes: () => Promise<void>): Promise<void> {
  return new Promise((resolve, reject) =>
    Alert.alert(title, text, [
      { text: yes, onPress: () => void onYes().then(resolve, reject) },
      { text: no, style: 'cancel', onPress: () => resolve() },
    ]),
  );
}
