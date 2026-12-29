import type { Tour, TourPeak } from '@/lib/db';
import { dateLong, duration, km, kmExact, kmh, meters } from '@/lib/format';
import { haversine, type ProfilePoint } from '@/lib/geo';
import { MAP_TYPES, type MapTypeId } from '@/theme/map';
import type { FilmData, FilmPoint } from './engine';
import type { FilmPhoto } from './types';

const MAX_POINTS = 1500;
/** mehr Fotos machen den Film zu lang */
export const MAX_PHOTOS = 12;

export const FILM_LENGTHS = [20, 40, 60] as const;

const SOURCES: Partial<Record<MapTypeId, string>> = {
  topo: '© OpenStreetMap-Mitwirkende, SRTM · © OpenTopoMap (CC-BY-SA)',
  satellit: 'Bilder © Esri, Maxar, Earthstar Geographics · Orte © OpenStreetMap-Mitwirkende',
};

function buildTrack(profile: ProfilePoint[]): FilmPoint[] {
  const total = profile[profile.length - 1].d;
  const out: FilmPoint[] = [];
  let prev: ProfilePoint | null = null;
  let kept = -Infinity;
  profile.forEach((p, i) => {
    // Nach einer Pause an anderer Stelle weiter: Die Distanz steht still, der Ort springt
    const gap = !!prev && p.d === prev.d && haversine(prev.lat, prev.lon, p.lat, p.lon) > 20;
    prev = p;
    if (!gap && i > 0 && i < profile.length - 1 && p.d - kept < total / MAX_POINTS) return;
    kept = p.d;
    out.push({ lon: p.lon, lat: p.lat, d: p.d, ele: p.ele, ...(gap ? { gap } : {}), text: [km(p.d), meters(p.ele), duration(p.mt)] });
  });
  return out;
}

/** Stelle auf der Strecke, an der man zur Zeit t war. Ohne passende Zeit kommt das Foto am Ziel. */
export function placeOf(t: number | null, profile: ProfilePoint[]): number {
  const last = profile[profile.length - 1];
  if (t == null || t > last.t || t < profile[0].t - 60_000) return last.d;
  return profile.find((p) => p.t >= t)?.d ?? last.d;
}

export function buildFilm({ tour, sport, profile, peaks, photos, mapType, wide, seconds, colors }: {
  tour: Tour; sport: string; profile: ProfilePoint[]; peaks: TourPeak[]; photos: FilmPhoto[]; mapType: MapTypeId; wide: boolean; seconds: number;
  colors: FilmData['colors'];
}): FilmData {
  const type = MAP_TYPES.find((m) => m.id === mapType) ?? MAP_TYPES[0];
  return {
    title: tour.name,
    sub: `${sport} · ${dateLong(tour.started_at)}`,
    track: buildTrack(profile),
    stats: [
      { label: 'Zeit', value: duration(tour.moving_time) },
      { label: 'Distanz', value: kmExact(tour.distance) },
      { label: 'Ø-Tempo', value: kmh(tour.avg_speed) },
      { label: 'Aufstieg', value: meters(tour.ascent) },
    ],
    peaks: peaks.map((p) => ({ name: p.name, ele: p.ele != null ? meters(p.ele) : null, lon: p.lon, lat: p.lat, d: placeOf(p.t, profile) })),
    photos: photos.map((p) => ({ id: p.id, d: placeOf(p.t, profile), t: p.t ?? Infinity })).sort((a, b) => a.d - b.d || a.t - b.t).map(({ id, d }) => ({ id, d })),
    mapStyle: type.style,
    attribution: SOURCES[type.id] ?? '© OpenStreetMap-Mitwirkende · OpenFreeMap · © OpenMapTiles',
    wide,
    seconds,
    colors,
  };
}
