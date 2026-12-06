import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { getPlan, getPoints, getSport, getTour, insertFullTour, listSports, savePlan } from './db';
import type { TrackPoint } from './geo';
import { brouterProfile, routeFromLine, type RoutePoint, thinLine, waypointsFromLine } from './routing';
import { parseGpx, parseGpxRoute, toGpx } from './gpx';

/** Sportart aus Name/Typ der GPX-Datei erraten, sonst die Vorgabe */
function guessSport(name: string | null, type: string | null, fallback: string): string {
  const s = `${name ?? ''} ${type ?? ''}`.toLowerCase();
  const rules: [RegExp, string][] = [
    [/mountainbike|mtb|mountain_bik/, 'mtb'],
    [/rad|bike|cycl|gravel|fahrrad|touringbicycle|racebike/, 'rad'],
    [/lauf|run|jog/, 'laufen'],
    [/wander|hik|walk|spazier|berg/, 'wandern'],
  ];
  const known = new Set(listSports().map((x) => x.id));
  for (const [re, id] of rules) if (re.test(s) && known.has(id)) return id;
  // Eigene Sportarten über ihren Namen erkennen
  const own = listSports().find((x) => s.includes(x.name.toLowerCase()));
  return own?.id ?? fallback;
}

export type ImportResult = { imported: number; skipped: number; failed: number };

type Progress = (done: number, total: number) => void;
type Picked = { name: string; uri: string };

export async function importGpxFiles(fallbackSport: string, onProgress?: Progress): Promise<ImportResult | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: '*/*', multiple: true, copyToCacheDirectory: true });
  if (res.canceled) return null;
  const files = res.assets.filter((a) => a.name.toLowerCase().endsWith('.gpx'));
  const result = await importList(files, fallbackSport, onProgress);
  result.failed += res.assets.length - files.length;
  return result;
}

/** GPX-Dateien, die am PC über iTunes/Geräte-App in den Touren-Ordner gelegt wurden */
export function sharedFolderGpx(): File[] {
  try {
    return Paths.document
      .list()
      .filter((x): x is File => x instanceof File && x.name.toLowerCase().endsWith('.gpx'));
  } catch {
    return [];
  }
}

/** Importiert alle GPX-Dateien aus dem freigegebenen Ordner und verschiebt sie danach nach „Importiert“ */
export async function importSharedFolder(fallbackSport: string, onProgress?: Progress): Promise<ImportResult> {
  const files = sharedFolderGpx();
  const result = await importList(files.map((f) => ({ name: f.name, uri: f.uri })), fallbackSport, onProgress);
  const done = new Directory(Paths.document, 'Importiert');
  if (!done.exists) done.create();
  for (const f of files) {
    try {
      const target = new File(done, f.name);
      if (target.exists) target.delete();
      f.move(done);
    } catch {
      // Datei bleibt liegen, wird beim nächsten Mal als „schon vorhanden“ erkannt
    }
  }
  return result;
}

async function importList(files: Picked[], fallbackSport: string, onProgress?: Progress): Promise<ImportResult> {
  const result: ImportResult = { imported: 0, skipped: 0, failed: 0 };
  for (let i = 0; i < files.length; i++) {
    try {
      const xml = await new File(files[i].uri).text();
      const gpx = parseGpx(xml);
      if (gpx.points.length < 2) {
        result.failed++;
      } else {
        const name = gpx.name?.trim() || files[i].name.replace(/\.gpx$/i, '');
        const id = insertFullTour(name, guessSport(gpx.name, gpx.type, fallbackSport), gpx.points, 'gpx');
        if (id) result.imported++;
        else result.skipped++;
      }
    } catch {
      result.failed++;
    }
    onProgress?.(i + 1, files.length);
    await new Promise((r) => setTimeout(r, 0)); // Oberfläche zwischendurch aktualisieren lassen
  }
  return result;
}

export async function shareTourGpx(tourId: number) {
  const tour = getTour(tourId);
  if (!tour) return;
  const safe = tour.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'Tour';
  const date = new Date(tour.started_at).toISOString().slice(0, 10);
  const file = new File(Paths.cache, `${date} ${safe}.gpx`);
  if (file.exists) file.delete();
  file.create();
  file.write(toGpx(tour.name, getPoints(tourId)));
  await Sharing.shareAsync(file.uri, { mimeType: 'application/gpx+xml', UTI: 'com.topografix.gpx', dialogTitle: 'Tour als GPX teilen' });
}

/** Geplante Tour als GPX teilen (ohne Zeitstempel), z. B. für Komoot oder ein Navi */
export async function sharePlanGpx(planId: number) {
  const plan = getPlan(planId);
  if (!plan) return;
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const line = JSON.parse(plan.line) as [number, number, number?][];
  const pts = line
    .map((p) => `      <trkpt lat="${p[1].toFixed(7)}" lon="${p[0].toFixed(7)}">${p[2] != null ? `<ele>${Number(p[2]).toFixed(1)}</ele>` : ''}</trkpt>`)
    .join('\n');
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="Summit" xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>${esc(plan.name)}</name>
    <trkseg>
${pts}
    </trkseg>
  </trk>
</gpx>
`;
  const safe = plan.name.replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'Geplante Tour';
  const file = new File(Paths.cache, `${safe}.gpx`);
  if (file.exists) file.delete();
  file.create();
  file.write(xml);
  await Sharing.shareAsync(file.uri, { mimeType: 'application/gpx+xml', UTI: 'com.topografix.gpx', dialogTitle: 'Geplante Tour als GPX teilen' });
}

/** Aus Trackpunkten (GPX oder gefahrene Tour) eine Planung machen. Liefert die id. */
function planFromPoints(name: string, sport: string, points: TrackPoint[], source: 'gpx' | 'tour'): number {
  const sp = getSport(sport);
  const kind = brouterProfile(sp?.icon, sp?.name).kind;
  const line = thinLine(points.map((p) => [p.lon, p.lat, p.ele ?? undefined] as RoutePoint));
  const route = routeFromLine(line, kind);
  return savePlan(null, {
    name,
    sport,
    waypoints: JSON.stringify(waypointsFromLine(line)),
    line: JSON.stringify(line),
    routed: 1,
    distance: route.distance,
    ascent: route.ascent,
    descent: route.descent,
    duration: route.duration,
    source,
  });
}

/** GPX-Dateien als Planung übernehmen (z. B. eine Route aus Komoot oder von einer Webseite) */
export async function importGpxAsPlans(fallbackSport: string): Promise<{ ids: number[]; failed: number } | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: '*/*', multiple: true, copyToCacheDirectory: true });
  if (res.canceled) return null;
  const ids: number[] = [];
  let failed = 0;
  for (const a of res.assets) {
    try {
      if (!a.name.toLowerCase().endsWith('.gpx')) throw new Error('keine GPX');
      const gpx = parseGpxRoute(await new File(a.uri).text());
      if (gpx.points.length < 2) throw new Error('leer');
      const name = gpx.name?.trim() || a.name.replace(/\.gpx$/i, '');
      ids.push(planFromPoints(name, guessSport(gpx.name, gpx.type, fallbackSport), gpx.points, 'gpx'));
    } catch {
      failed++;
    }
  }
  return { ids, failed };
}

/** Eine gefahrene Tour als Planung speichern, z. B. um sie nochmal nachzufahren */
export function planFromTour(tourId: number): number | null {
  const tour = getTour(tourId);
  const points = getPoints(tourId).filter((p) => p.acc == null || p.acc <= 35);
  if (!tour || points.length < 2) return null;
  return planFromPoints(tour.name, tour.sport, points, 'tour');
}
