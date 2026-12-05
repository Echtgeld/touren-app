// Wandelt die Overpass-Antwort (natural=peak mit Namen) in eine kompakte Liste um:
// [osmId, lat, lon, höhe|null, name], sortiert nach Breite (für schnelle Suche in der App).
import { readFileSync, writeFileSync } from 'node:fs';

const [, , input, output] = process.argv;
const data = JSON.parse(readFileSync(input, 'utf8'));
const seen = new Set();
const out = [];
for (const e of data.elements ?? []) {
  if (e.type !== 'node' || !e.tags?.name || seen.has(e.id)) continue;
  seen.add(e.id);
  const raw = String(e.tags.ele ?? '').replace(',', '.').replace(/[^0-9.\-]/g, '');
  const ele = raw ? Math.round(Number(raw)) : null;
  out.push([e.id, Math.round(e.lat * 1e5) / 1e5, Math.round(e.lon * 1e5) / 1e5, Number.isFinite(ele) && ele > -500 && ele < 9000 ? ele : null, e.tags.name]);
}
out.sort((a, b) => a[1] - b[1]);
if (out.length < 1000) throw new Error(`Nur ${out.length} Gipfel gefunden, Abbruch`);
writeFileSync(output, JSON.stringify(out));
console.log(`${out.length} Gipfel gespeichert`);
