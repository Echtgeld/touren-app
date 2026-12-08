import { getPlan, getPoints, getSetting, getSport, getTour, setTourWays } from './db';
import { haversine } from './geo';
import { brouterProfile, brouterRoute, type LngLat, type WayMix } from './routing';

/**
 * Wegarten (Asphalt, Schotter, Pfad) für eine gefahrene Tour.
 * 1. Nachgefahrene Planung: ohne Internet aus der Planung übernehmen, wenn die Tour ihr gefolgt ist.
 * 2. Sonst nur auf Knopfdruck: vereinfachte Punkte der Strecke gehen an BRouter, der die Wege dazu sucht.
 */

/** Nach dem Aufzeichnen: Wegarten der nachgefahrenen Planung übernehmen, wenn die Tour größtenteils auf ihr lag */
export function copyWaysFromGuide(tourId: number) {
  const guide = getSetting('guideTour') ?? '';
  if (!guide.startsWith('p:')) return;
  const plan = getPlan(Number(guide.slice(2)));
  if (!plan?.ways) return;
  const line = JSON.parse(plan.line) as number[][];
  const pts = getPoints(tourId).filter((p) => p.acc == null || p.acc <= 35);
  if (pts.length < 10 || line.length < 2) return;
  // Stichprobe: Anteil der Punkte, die näher als 60 m an der Planung liegen
  const step = Math.max(1, Math.floor(pts.length / 200));
  let near = 0;
  let total = 0;
  for (let i = 0; i < pts.length; i += step) {
    total++;
    const p = pts[i];
    for (let j = 0; j < line.length; j += 2) {
      if (haversine(p.lat, p.lon, line[j][1], line[j][0]) < 60) {
        near++;
        break;
      }
    }
  }
  if (near / total >= 0.8) setTourWays(tourId, plan.ways);
}

/** Auf Knopfdruck: Wegarten über BRouter ermitteln (vereinfachte Strecke, etwa alle 300 m ein Punkt) */
export async function fetchTourWays(tourId: number): Promise<WayMix> {
  const tour = getTour(tourId);
  const sp = tour ? getSport(tour.sport) : null;
  const kind = brouterProfile(sp?.icon, sp?.name);
  const pts = getPoints(tourId).filter((p) => p.acc == null || p.acc <= 35);
  if (pts.length < 2) throw new Error('Zu wenige Punkte');
  const sample: LngLat[] = [[pts[0].lon, pts[0].lat]];
  let d = 0;
  for (let i = 1; i < pts.length; i++) {
    d += haversine(pts[i - 1].lat, pts[i - 1].lon, pts[i].lat, pts[i].lon);
    if (d >= 300) {
      sample.push([pts[i].lon, pts[i].lat]);
      d = 0;
    }
  }
  const last = pts[pts.length - 1];
  sample.push([last.lon, last.lat]);
  // In Stücken zu höchstens 40 Punkten anfragen und zusammenzählen
  const mix: WayMix = { asphalt: 0, schotter: 0, pfad: 0, unbekannt: 0 };
  for (let i = 0; i < sample.length - 1; i += 39) {
    const chunk = sample.slice(i, i + 40);
    if (chunk.length < 2) break;
    const r = await brouterRoute(chunk, kind.profile, kind.kind);
    if (r.ways) for (const k of Object.keys(mix) as (keyof WayMix)[]) mix[k] += r.ways[k];
  }
  if (mix.asphalt + mix.schotter + mix.pfad + mix.unbekannt === 0) throw new Error('Keine Wegarten gefunden');
  setTourWays(tourId, JSON.stringify(mix));
  return mix;
}
