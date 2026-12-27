import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { getPlan, getPoints, getSport, getTour, insertFullTour, listPlans, tourSports, savePlan } from './db';
import type { TrackPoint } from './geo';
import { brouterProfile, routeFromLine, type RoutePoint, thinLine, waypointsFromLine } from './routing';
import { parseGpx, parseGpxRoute, toGpx } from './gpx';

/** Sportart aus Name/Typ der GPX-Datei erraten, sonst die Vorgabe */
function guessSport(name: string | null, type: string | null, fallback: string): string {
  const s = `${name ?? ''} ${type ?? ''}`.toLowerCase();
  const rules: [RegExp, string][] = [
    [/mountainbike|mtb|mountain_bik/, 'mtb'],
    [/rad|bike|cycl|gravel|fahrrad|touringbicycle|racebike/, 'rad'],
    [/lauf|\brun|running|jog/, 'laufen'], // nicht nur „run“, das steckt auch in „Wanderung“,
    [/wander|hik|walk|spazier|berg/, 'wandern'],
  ];
  const known = new Set(tourSports().map((x) => x.id));
  for (const [re, id] of rules) if (re.test(s) && known.has(id)) return id;
  // Eigene Sportarten über ihren Namen erkennen
  const own = tourSports().find((x) => s.includes(x.name.toLowerCase()));
  return own?.id ?? fallback;
}

export type ImportResult = { ids: number[]; skipped: number; failed: number; /** gelesene Dateien (auch schon vorhandene) */ read: string[] };

type Progress = (done: number, total: number) => void;
export type GpxFile = { name: string; uri: string };

const isGpx = (name: string) => name.toLowerCase().endsWith('.gpx');

/** Einzelne Dateien auswählen. „other“ = gewählte Dateien, die keine GPX-Dateien sind. */
export async function pickGpxFiles(): Promise<{ files: GpxFile[]; other: number } | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: '*/*', multiple: true, copyToCacheDirectory: true });
  if (res.canceled) return null;
  const files = res.assets.filter((a) => isGpx(a.name)).map((a) => ({ name: a.name, uri: a.uri }));
  return { files, other: res.assets.length - files.length };
}

/** Einen Ordner auswählen und seine GPX-Dateien auflisten (ohne Unterordner), null = abgebrochen */
export async function pickGpxFolder(): Promise<GpxFile[] | null> {
  let folder: Directory;
  try {
    folder = await Directory.pickDirectoryAsync();
  } catch (e) {
    // Abbrechen meldet das iPhone als Fehler
    if (/cancel/i.test(`${(e as { code?: string }).code ?? ''} ${String(e)}`)) return null;
    throw e;
  }
  return folder
    .list()
    .filter((x): x is File => x instanceof File && isGpx(x.name))
    .map((f) => ({ name: f.name, uri: f.uri }))
    .sort((a, b) => a.name.localeCompare(b.name, 'de', { numeric: true }));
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

/** Übernommene Dateien aus dem freigegebenen Ordner nach „Importiert“ verschieben */
export function moveImported(uris: string[]) {
  const done = new Directory(Paths.document, 'Importiert');
  if (!done.exists) done.create();
  for (const uri of uris) {
    try {
      const f = new File(uri);
      const target = new File(done, f.name);
      if (target.exists) target.delete();
      f.move(done);
    } catch {
      // Datei bleibt liegen, wird beim nächsten Mal als „schon vorhanden“ erkannt
    }
  }
}

/** Liest die Dateien nacheinander. „add“ speichert eine Datei und liefert die id, null = schon vorhanden. */
async function importList(files: GpxFile[], add: (xml: string, fileName: string) => number | null, onProgress?: Progress): Promise<ImportResult> {
  const result: ImportResult = { ids: [], skipped: 0, failed: 0, read: [] };
  for (let i = 0; i < files.length; i++) {
    try {
      const id = add(await new File(files[i].uri).text(), files[i].name.replace(/\.gpx$/i, ''));
      if (id) result.ids.push(id);
      else result.skipped++;
      result.read.push(files[i].uri);
    } catch {
      result.failed++;
    }
    onProgress?.(i + 1, files.length);
    await new Promise((r) => setTimeout(r, 0)); // Oberfläche zwischendurch aktualisieren lassen
  }
  return result;
}

/** GPX-Dateien als gefahrene Touren übernehmen */
export function importGpxAsTours(files: GpxFile[], fallbackSport: string, onProgress?: Progress): Promise<ImportResult> {
  return importList(files, (xml, fileName) => {
    const gpx = parseGpx(xml);
    if (gpx.points.length < 2) throw new Error('leer');
    return insertFullTour(gpx.name?.trim() || fileName, guessSport(gpx.name, gpx.type, fallbackSport), gpx.points, 'gpx');
  }, onProgress);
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

const planLine = (points: TrackPoint[]) => thinLine(points.map((p) => [p.lon, p.lat, p.ele ?? undefined] as RoutePoint));

/** Aus einer Linie (GPX oder gefahrene Tour) eine Planung machen. Liefert die id. */
function planFromLine(name: string, sport: string, line: RoutePoint[], source: 'gpx' | 'tour'): number {
  const sp = getSport(sport);
  const kind = brouterProfile(sp?.icon, sp?.name).kind;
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
export function importGpxAsPlans(files: GpxFile[], fallbackSport: string, onProgress?: Progress): Promise<ImportResult> {
  // Gleicher Verlauf = schon vorhanden, damit ein Ordner gefahrlos zweimal importiert werden kann
  const known = new Set(listPlans().map((p) => p.line));
  return importList(files, (xml, fileName) => {
    const gpx = parseGpxRoute(xml);
    if (gpx.points.length < 2) throw new Error('leer');
    const line = planLine(gpx.points);
    const key = JSON.stringify(line);
    if (known.has(key)) return null;
    known.add(key);
    return planFromLine(gpx.name?.trim() || fileName, guessSport(gpx.name, gpx.type, fallbackSport), line, 'gpx');
  }, onProgress);
}

/** Eine gefahrene Tour als Planung speichern, z. B. um sie nochmal nachzufahren */
export function planFromTour(tourId: number): number | null {
  const tour = getTour(tourId);
  const points = getPoints(tourId).filter((p) => p.acc == null || p.acc <= 35);
  if (!tour || points.length < 2) return null;
  return planFromLine(tour.name, tour.sport, planLine(points), 'tour');
}
