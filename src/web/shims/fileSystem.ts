import { readAll, remove, write } from '../store';

/**
 * Ersatz für expo-file-system im Browser: Dateien liegen im Arbeitsspeicher.
 * Nur Vorschaubilder der Touren bleiben dauerhaft gespeichert.
 */

const files = new Map<string, Blob>();
const urls = new Map<string, string>(); // Pfad → blob:-Adresse
const paths = new Map<string, string>(); // blob:-Adresse → Pfad
const KEEP = 'cache/vorschau/';

export async function loadFiles() {
  for (const [path, blob] of await readAll<Blob>('dateien')) files.set(path, blob);
}

function put(path: string, blob: Blob) {
  drop(path);
  files.set(path, blob);
  if (path.startsWith(KEEP)) write('dateien', path, blob).catch(() => {});
}

function drop(path: string) {
  const url = urls.get(path);
  if (url) {
    URL.revokeObjectURL(url);
    urls.delete(path);
    paths.delete(url);
  }
  if (files.delete(path) && path.startsWith(KEEP)) remove('dateien', path).catch(() => {});
}

let count = 0;
/** Datei aus dem Browser (Auswahl, Kartenbild) ablegen, liefert ihre Adresse */
export function register(blob: Blob, name = 'datei'): string {
  const path = `temp/${++count}/${name}`;
  put(path, blob);
  return new File(path).uri;
}

const join = (parts: (string | File | Directory)[]) => parts.map((p) => (typeof p === 'string' ? paths.get(p) ?? p : p.path)).join('/').replace(/\/+/g, '/');

export class File {
  path: string;
  constructor(...parts: (string | File | Directory)[]) {
    this.path = join(parts);
  }
  get name() {
    return this.path.slice(this.path.lastIndexOf('/') + 1);
  }
  get exists() {
    return files.has(this.path);
  }
  get uri(): string {
    const known = urls.get(this.path);
    if (known) return known;
    const blob = files.get(this.path);
    if (!blob) return this.path;
    const url = URL.createObjectURL(blob);
    urls.set(this.path, url);
    paths.set(url, this.path);
    return url;
  }
  get blob() {
    const b = files.get(this.path);
    if (!b) throw new Error(`Datei fehlt: ${this.name}`);
    return b;
  }
  create() {
    put(this.path, new Blob([]));
  }
  write(data: string | Uint8Array) {
    put(this.path, new Blob([data as BlobPart]));
  }
  arrayBuffer() {
    return this.blob.arrayBuffer();
  }
  text() {
    return this.blob.text();
  }
  delete() {
    drop(this.path);
  }
  copy(to: File | Directory) {
    put(to instanceof Directory ? join([to, this.name]) : to.path, this.blob);
  }
  move(to: File | Directory) {
    this.copy(to);
    drop(this.path);
    this.path = to instanceof Directory ? join([to, this.name]) : to.path;
  }
}

export class Directory {
  path: string;
  exists = true;
  constructor(...parts: (string | File | Directory)[]) {
    this.path = join(parts);
  }
  create(_options?: object) {}
  /** Ordnerauswahl des Browsers. Dateien aus Unterordnern bleiben weg, wie am iPhone. */
  static pickDirectoryAsync(): Promise<Directory> {
    return new Promise((resolve, reject) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.webkitdirectory = true;
      input.style.display = 'none';
      document.body.appendChild(input);
      input.onchange = () => {
        input.remove();
        const dir = new Directory(`temp/${++count}`);
        for (const f of Array.from(input.files ?? [])) if (f.webkitRelativePath.split('/').length === 2) put(join([dir, f.name]), f);
        resolve(dir);
      };
      input.addEventListener('cancel', () => {
        input.remove();
        reject(new Error('cancelled'));
      });
      input.click();
    });
  }
  list(): (File | Directory)[] {
    return [...files.keys()].filter((p) => p.startsWith(`${this.path}/`)).map((p) => new File(p));
  }
}

export const Paths = { cache: new Directory('cache'), document: new Directory('dokumente') };
