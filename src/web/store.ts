/** Dauerhafter Speicher im Browser (IndexedDB): die Datenbankdatei und kleine Dateien wie Vorschaubilder */

let opened: Promise<IDBDatabase> | null = null;

function open() {
  opened ??= new Promise((resolve, reject) => {
    const r = indexedDB.open('summit', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('daten');
      r.result.createObjectStore('dateien');
    };
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  return opened;
}

type Store = 'daten' | 'dateien';

async function run<T>(store: Store, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const r = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve(r.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const read = <T>(store: Store, key: string) => run<T | undefined>(store, 'readonly', (s) => s.get(key));
export const write = (store: Store, key: string, value: unknown) => run(store, 'readwrite', (s) => s.put(value, key));
export const remove = (store: Store, key: string) => run(store, 'readwrite', (s) => s.delete(key));

export async function readAll<T>(store: Store): Promise<[string, T][]> {
  const [keys, values] = await Promise.all([
    run(store, 'readonly', (s) => s.getAllKeys()),
    run<T[]>(store, 'readonly', (s) => s.getAll()),
  ]);
  return keys.map((k, i) => [String(k), values[i]]);
}
