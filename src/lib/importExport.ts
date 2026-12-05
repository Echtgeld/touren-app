import * as DocumentPicker from 'expo-document-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { getPoints, getTour, insertFullTour, listSports } from './db';
import { parseGpx, toGpx } from './gpx';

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
