import { StaticMapImageManager } from '@maplibre/maplibre-react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { useEffect, useState } from 'react';

/**
 * Vorschaubilder mit echter Karte im Hintergrund (wie bei Komoot).
 * Jedes Bild wird einmal erzeugt und im Cache des iPhones gespeichert.
 * Die Route selbst wird darübergezeichnet, deshalb nutzt das Bild eine feste Mitte und Zoomstufe.
 */

const TILE = 512; // MapLibre rechnet mit 512er Kacheln
const VERSION = 'v2';
/**
 * iOS schreibt den Kartenhinweis (z. B. „Bilder © Esri …“ beim Satellitenbild) unten ins Bild.
 * Das Bild wird deshalb oben und unten um diesen Rand höher erzeugt und beim Anzeigen abgeschnitten.
 */
export const THUMB_CROP = 28;

export type ThumbView = { cx: number; cy: number; zoom: number; size: number };

const mercX = (lon: number) => (lon + 180) / 360;
const mercY = (lat: number) => {
  const s = Math.sin((lat * Math.PI) / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
};
const unMercX = (x: number) => x * 360 - 180;
const unMercY = (y: number) => (Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) * 360) / Math.PI - 90;

/** Mitte und Zoom so wählen, dass die ganze Route mit etwas Rand ins Bild passt */
export function thumbView(pts: [number, number][], size: number, pad = 10): ThumbView | null {
  if (pts.length < 2) return null;
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [lon, lat] of pts) {
    const x = mercX(lon), y = mercY(lat);
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
  }
  const span = Math.max(x1 - x0, y1 - y0, 1e-9);
  const zoom = Math.max(3, Math.min(16, Math.log2((size - 2 * pad) / (span * TILE))));
  return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, zoom, size };
}

/** Punkt (Länge, Breite) in Bildkoordinaten */
export function project(v: ThumbView, lon: number, lat: number): [number, number] {
  const w = TILE * 2 ** v.zoom;
  return [(mercX(lon) - v.cx) * w + v.size / 2, (mercY(lat) - v.cy) * w + v.size / 2];
}

/* ---------- Erzeugen und Zwischenspeichern ---------- */

const dir = new Directory(Paths.cache, 'vorschau');
const memo = new Map<string, string>();
const waiting = new Map<string, ((uri: string | null) => void)[]>();
const queue: (() => Promise<void>)[] = [];
let busy = false;

async function pump() {
  if (busy) return;
  busy = true;
  while (queue.length) {
    const job = queue.shift()!;
    try {
      await job();
    } catch {
      // einzelnes Bild fehlgeschlagen, z. B. ohne Netz: dann bleibt die einfache Skizze
    }
  }
  busy = false;
}

function request(key: string, v: ThumbView, style: string | object, cb: (uri: string | null) => void) {
  const known = memo.get(key);
  if (known) return cb(known);
  const file = new File(dir, `${key}.png`);
  if (file.exists) {
    memo.set(key, file.uri);
    return cb(file.uri);
  }
  const list = waiting.get(key);
  if (list) return void list.push(cb);
  waiting.set(key, [cb]);
  queue.push(async () => {
    let result: string | null = null;
    try {
      if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
      const tmp = await StaticMapImageManager.createImage({
        center: [unMercX(v.cx), unMercY(v.cy)],
        zoom: v.zoom,
        mapStyle: style as string,
        width: v.size,
        height: v.size + 2 * THUMB_CROP,
        output: 'file',
        logo: false,
      });
      const src = new File(/^(file|blob):/.test(tmp) ? tmp : `file://${tmp}`);
      if (file.exists) file.delete();
      src.move(file);
      memo.set(key, file.uri);
      result = file.uri;
    } finally {
      const cbs = waiting.get(key) ?? [];
      waiting.delete(key);
      cbs.forEach((f) => f(result));
    }
  });
  pump();
}

/** Liefert die Adresse des Kartenbilds, sobald es fertig ist (sonst null) */
export function useMapThumb(id: number, line: string | null, mapTypeId: string, style: string | object, v: ThumbView | null): string | null {
  const key = v && line ? `${VERSION}-${id}-${mapTypeId}-${v.size}-${hash(line)}` : null;
  const [uri, setUri] = useState<string | null>(key ? memo.get(key) ?? null : null);
  useEffect(() => {
    if (!key || !v) return;
    let alive = true;
    request(key, v, style, (u) => alive && setUri(u));
    return () => {
      alive = false;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return uri;
}

/** Alle Vorschaubilder löschen (z. B. nach Zuschneiden einer Tour) */
export function clearThumbs(id?: number) {
  for (const k of [...memo.keys()]) if (id == null || k.includes(`-${id}-`)) memo.delete(k);
  try {
    if (!dir.exists) return;
    for (const f of dir.list()) if (id == null || f.name.includes(`-${id}-`)) f.delete();
  } catch {
    // egal
  }
}

function hash(s: string) {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
