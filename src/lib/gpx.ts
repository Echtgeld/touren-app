import { XMLParser } from 'fast-xml-parser';

import { type TrackPoint } from './geo';

export type ParsedGpx = { name: string | null; type: string | null; points: TrackPoint[] };

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '', parseTagValue: false });

const arr = <T,>(x: T | T[] | undefined): T[] => (x == null ? [] : Array.isArray(x) ? x : [x]);
const text = (x: unknown): string | null => (x == null ? null : typeof x === 'object' ? String((x as { '#text'?: unknown })['#text'] ?? '') : String(x));

/** Liest Tracks aus einer GPX-Datei (Komoot, Garmin, Strava, …). Jeder Track-Abschnitt wird ein eigener Abschnitt. */
export function parseGpx(xml: string): ParsedGpx {
  const doc = parser.parse(xml)?.gpx;
  if (!doc) throw new Error('Keine GPX-Datei');
  const points: TrackPoint[] = [];
  let seg = 0;
  let type: string | null = null;
  let name = text(doc.metadata?.name);
  for (const trk of arr(doc.trk)) {
    name = name ?? text(trk.name);
    type = type ?? text(trk.type);
    for (const s of arr(trk.trkseg)) {
      for (const p of arr(s.trkpt) as Record<string, unknown>[]) {
        const t = text(p.time);
        const lat = Number(p.lat);
        const lon = Number(p.lon);
        if (!t || !Number.isFinite(lat) || !Number.isFinite(lon)) continue;
        const ele = text(p.ele);
        points.push({ t: Date.parse(t), lat, lon, ele: ele != null ? Number(ele) : null, acc: null, speed: null, seg });
      }
      seg++;
    }
  }
  points.sort((a, b) => a.t - b.t);
  return { name, type, points: points.filter((p) => Number.isFinite(p.t)) };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function toGpx(name: string, points: TrackPoint[]): string {
  const segs = new Map<number, TrackPoint[]>();
  for (const p of points) {
    if (!segs.has(p.seg)) segs.set(p.seg, []);
    segs.get(p.seg)!.push(p);
  }
  const body = [...segs.values()]
    .map(
      (ps) =>
        `    <trkseg>\n${ps
          .map(
            (p) =>
              `      <trkpt lat="${p.lat.toFixed(7)}" lon="${p.lon.toFixed(7)}">${p.ele != null ? `<ele>${p.ele.toFixed(1)}</ele>` : ''}<time>${new Date(p.t).toISOString()}</time></trkpt>`,
          )
          .join('\n')}\n    </trkseg>`,
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Summit" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>${esc(name)}</name></metadata>
  <trk>
    <name>${esc(name)}</name>
${body}
  </trk>
</gpx>
`;
}
