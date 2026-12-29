import { OfflineManager } from '@maplibre/maplibre-react-native';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert } from 'react-native';

import { getSetting, listPlans, listTours, setSetting, speedKindOf } from '@/lib/db';
import { type Box, boxOf } from '@/lib/mapFit';
import { doneAt, linkPlans } from '@/lib/planLink';
import { IS_WEB } from '@/lib/platform';
import { MAP_TYPES } from '@/theme/map';

/** Eine gespeicherte Offline-Karte */
export type Region = { id: string; name: string; percent: number; sizeMb: number; done: boolean; bounds: Box; /** nicht „Standard“ (vor 00.00.141 möglich), zählt deshalb nicht als vorhanden */ other: boolean };

const MIN_ZOOM = 8;
const MAX_ZOOM = 15;
/** Offline gibt es nur „Standard“: Die Luftbilder darf man nicht speichern, bei „Topografisch“ ist es nicht geklärt */
export const OFFLINE_STYLE = MAP_TYPES[0].style as string;

/* ---------- Bereiche vergleichen ---------- */

const EPS = 1e-6;
export const contains = (a: Box, b: Box) => a[0] <= b[0] + EPS && a[1] <= b[1] + EPS && a[2] >= b[2] - EPS && a[3] >= b[3] - EPS;
const areaOf = ([w, s, e, n]: Box) => (e - w) * (n - s);

/** Region, in der der Bereich schon ganz liegt: fertige vor ladenden, sonst die kleinste */
export function regionWith(box: Box, regions: Region[]): Region | null {
  return regions
    .filter((r) => !r.other && contains(r.bounds, box))
    .sort((a, b) => Number(b.done) - Number(a.done) || areaOf(a.bounds) - areaOf(b.bounds))[0] ?? null;
}

/** Meldung, wenn der Bereich schon in einer Region liegt */
export function alertCovered(r: Region) {
  Alert.alert('Schon offline', `Der Bereich liegt in „${r.name}“${r.done ? '.' : ', diese Karte wird gerade geladen.'}`);
}

/** Rahmen der Regionen für die Karte */
export const regionFrames = (list: Pick<Region, 'name' | 'bounds'>[]): GeoJSON.FeatureCollection => ({
  type: 'FeatureCollection',
  features: list.map(({ name, bounds: [w, s, e, n] }) => ({
    type: 'Feature',
    properties: { name },
    geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] },
  })),
});

/** Breite und Höhe in km */
function sides([w, s, e, n]: Box) {
  return { x: (e - w) * 111.32 * Math.cos((((s + n) / 2) * Math.PI) / 180), y: (n - s) * 110.574 };
}

/** „24 × 18 km“ */
export function sizeText(box: Box) {
  const { x, y } = sides(box);
  const t = (v: number) => v.toLocaleString('de-DE', { maximumFractionDigits: v < 10 ? 1 : 0 });
  return `${t(x)} × ${t(y)} km`;
}

/** Schriften und Symbole, die MapLibre bei jeder Region mitzählt */
const BASE_MB = 6;
/** Mittlere Größe einer Kachel in KB je Zoomstufe ab 8, gemessen im Allgäu. Feiner als 14 gibt es keine eigenen Kacheln. */
const TILE_KB = [240, 210, 110, 66, 36, 21, 17];

/** Ungefähre Größe des Downloads. In Städten sind die Kacheln größer, dort wird es mehr. */
export function estimateMb([w, s, e, n]: Box) {
  const y = (lat: number) => (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2;
  let kb = 0;
  TILE_KB.forEach((size, i) => {
    const count = 2 ** (MIN_ZOOM + i);
    const cols = Math.floor(((e + 180) / 360) * count) - Math.floor(((w + 180) / 360) * count) + 1;
    const rows = Math.floor(y(s) * count) - Math.floor(y(n) * count) + 1;
    kb += cols * rows * size;
  });
  return BASE_MB + kb / 1024;
}

/* ---------- Laden und Löschen ---------- */

async function readRegions(): Promise<Region[]> {
  if (IS_WEB) return [];
  const packs = await OfflineManager.getPacks();
  const list = await Promise.all(
    packs.map(async (p) => {
      const st = await p.status();
      // gerade gelöscht
      if (!st) return null;
      const done = st.state === 'complete' || (st.state !== 'active' && st.percentage >= 100);
      // Nach einem Neustart der App laden angefangene Regionen nicht von selbst weiter
      if (!done && st.state === 'inactive') p.resume().catch(() => {});
      const style = p.metadata?.style;
      return {
        id: p.id,
        name: String(p.metadata?.name ?? 'Region'),
        percent: Math.min(99, Math.floor(st.percentage) || 0),
        sizeMb: st.completedResourceSize / 1024 / 1024,
        done,
        bounds: p.bounds as Box,
        other: !!style && style !== MAP_TYPES[0].label,
      };
    }),
  );
  return list.filter((r) => r != null);
}

/** Neue Regionen, bei denen nach dem Laden noch nach kleineren darin geschaut wird */
const NEW_KEY = 'offlineNeu';
function newIds(): string[] {
  try {
    return JSON.parse(getSetting(NEW_KEY) || '[]') as string[];
  } catch {
    return [];
  }
}

/** Karte „Standard“ für einen Bereich laden */
export async function saveRegion(name: string, bounds: Box) {
  OfflineManager.setTileCountLimit(200000);
  const pack = await OfflineManager.createPack(
    { mapStyle: OFFLINE_STYLE, bounds, minZoom: MIN_ZOOM, maxZoom: MAX_ZOOM, metadata: { name } },
    () => {},
    (_p, err) => Alert.alert('Download-Fehler', err.message),
  );
  setSetting(NEW_KEY, JSON.stringify([...newIds(), pack.id]));
}

const quoted = (names: string[]) => {
  const shown = names.slice(0, 3).map((n) => `„${n}“`);
  const rest = names.length - shown.length;
  if (rest > 0) return `${shown.join(', ')} und ${rest} weitere`;
  return shown.length > 1 ? `${shown.slice(0, -1).join(', ')} und ${shown[shown.length - 1]}` : shown[0];
};

/** Ist eine neue Region fertig und enthält kleinere, anbieten, diese zu löschen. Fragt je Region nur einmal. */
function offerCleanup(regions: Region[], reload: () => void) {
  const waiting = newIds();
  if (!waiting.length) return;
  const known = waiting.filter((id) => regions.some((r) => r.id === id));
  const big = regions.find((r) => r.done && known.includes(r.id));
  const left = known.filter((id) => id !== big?.id);
  if (left.length !== waiting.length) setSetting(NEW_KEY, JSON.stringify(left));
  const small = big ? regions.filter((r) => r.id !== big.id && contains(big.bounds, r.bounds)) : [];
  if (!big || !small.length) return;
  const one = small.length === 1;
  Alert.alert(one ? 'Kleinere Region löschen?' : 'Kleinere Regionen löschen?', `${quoted(small.map((r) => r.name))} ${one ? 'liegt' : 'liegen'} ganz in „${big.name}“ und ${one ? 'wird' : 'werden'} nicht mehr gebraucht.`, [
    { text: 'Behalten', style: 'cancel' },
    {
      text: 'Löschen',
      style: 'destructive',
      onPress: async () => {
        for (const r of small) await OfflineManager.deletePack(r.id).catch(() => {});
        reload();
      },
    },
  ]);
}

/** Offene Planungen, die diese Region brauchen: `whole` liegen ganz darin, `partly` nur mit einem Teil des Wegs. Was eine andere Region ganz abdeckt, zählt nicht. */
function plansNeeding(region: Region, regions: Region[]): { whole: string[]; partly: string[] } {
  if (region.other) return { whole: [], partly: [] };
  const others = regions.filter((r) => r.id !== region.id);
  const hits = listPlans().flatMap((plan) => {
    const line = JSON.parse(plan.line) as number[][];
    const box = boxOf(line);
    if (!box || regionWith(box, others)) return [];
    const whole = contains(region.bounds, box);
    return whole || line.some(([x, y]) => contains(region.bounds, [x, y, x, y])) ? [{ plan, whole }] : [];
  });
  if (!hits.length) return { whole: [], partly: [] };
  const tours = linkPlans(hits.map((h) => h.plan), listTours(), speedKindOf);
  const open = hits.filter(({ plan }) => doneAt(plan, tours.get(plan.id) ?? []) == null);
  const names = (whole: boolean) => open.filter((h) => h.whole === whole).map((h) => h.plan.name);
  return { whole: names(true), partly: names(false) };
}

/** Region nach Rückfrage löschen. Die Frage nennt immer, was mit den offenen Planungen ist, damit man sieht, dass geprüft wurde. */
export function confirmDelete(region: Region, regions: Region[], reload: () => void) {
  const { whole, partly } = plansNeeding(region, regions);
  const text = [
    whole.length > 0 && `Danach nicht mehr offline: ${quoted(whole)}.`,
    partly.length > 0 && `Nur teilweise in dieser Region: ${quoted(partly)}.`,
  ].filter(Boolean).join('\n\n') || 'Keine offene Planung braucht diese Region.';
  Alert.alert(`„${region.name}“ löschen?`, text, [
    { text: 'Abbrechen', style: 'cancel' },
    { text: 'Löschen', style: 'destructive', onPress: async () => { await OfflineManager.deletePack(region.id).catch(() => {}); reload(); } },
  ]);
}

/** Gespeicherte Regionen, solange eine lädt alle 3 Sekunden neu. `ready`: einmal gelesen */
export function useRegions() {
  const [regions, setRegions] = useState<Region[]>([]);
  const [ready, setReady] = useState(false);
  const [focused, setFocused] = useState(false);

  const reload = useCallback(async (): Promise<Region[]> => {
    const list = await readRegions();
    // Gleicher Stand: nichts neu zeichnen
    setRegions((old) => (JSON.stringify(old) === JSON.stringify(list) ? old : list));
    setReady(true);
    // Mit der frischen Liste, in einer alten würde die neue Region noch fehlen
    offerCleanup(list, reload);
    return list;
  }, []);

  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      reload();
      return () => setFocused(false);
    }, [reload]),
  );

  const loading = regions.some((r) => !r.done);
  useEffect(() => {
    if (!focused || !loading) return;
    const t = setInterval(reload, 3000);
    return () => clearInterval(t);
  }, [focused, loading, reload]);

  return { regions, ready, reload };
}
