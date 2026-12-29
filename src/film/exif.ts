/** Aufnahmezeit aus einem JPEG (EXIF DateTimeOriginal, Ortszeit der Kamera). null = nicht vorhanden. */
export function exifTime(buffer: ArrayBuffer): number | null {
  try {
    const v = new DataView(buffer);
    if (v.getUint16(0) !== 0xffd8) return null;
    let at = 2;
    while (v.getUint8(at) === 0xff) {
      const marker = v.getUint8(at + 1);
      if (marker === 0xda) return null; // ab hier kommen die Bilddaten
      if (marker === 0xe1 && v.getUint32(at + 4) === 0x45786966) return readTiff(v, at + 10);
      at += 2 + v.getUint16(at + 2);
    }
  } catch {
    // abgeschnittene oder fremde Datei
  }
  return null;
}

function readTiff(v: DataView, base: number): number | null {
  const le = v.getUint16(base) === 0x4949;
  const find = (dir: number, tag: number) => {
    const n = v.getUint16(dir, le);
    for (let i = 0; i < n; i++) if (v.getUint16(dir + 2 + i * 12, le) === tag) return dir + 2 + i * 12;
    return null;
  };
  const sub = find(base + v.getUint32(base + 4, le), 0x8769);
  if (sub == null) return null;
  const entry = find(base + v.getUint32(sub + 8, le), 0x9003);
  if (entry == null) return null;
  const from = base + v.getUint32(entry + 8, le);
  const text = String.fromCharCode(...new Uint8Array(v.buffer, from, 19));
  const m = text.match(/^(\d{4}):(\d\d):(\d\d) (\d\d):(\d\d):(\d\d)$/);
  if (!m) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number);
  const t = new Date(y, mo - 1, d, h, mi, s).getTime();
  return Number.isFinite(t) ? t : null;
}
