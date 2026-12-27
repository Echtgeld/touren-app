import { searchPeaks } from './peaks';

/** Ein Suchtreffer für das Suchfeld beim Planen */
export type Place = {
  key: string;
  name: string;
  /** Vollständige Adresse, z. B. „Musterweg 5, 87435 Kempten“ */
  address?: string;
  detail: string;
  lon: number;
  lat: number;
  /** [West, Süd, Ost, Nord], wenn der Ort eine Fläche hat (z. B. eine Stadt) */
  bbox?: [number, number, number, number];
  peak?: boolean;
};

const KIND: Record<string, string> = {
  city: 'Stadt',
  town: 'Stadt',
  village: 'Dorf',
  hamlet: 'Weiler',
  suburb: 'Ortsteil',
  locality: 'Ort',
  peak: 'Gipfel',
  alpine_hut: 'Hütte',
  wilderness_hut: 'Hütte',
  saddle: 'Sattel',
  lake: 'See',
  parking: 'Parkplatz',
  station: 'Bahnhof',
  halt: 'Haltestelle',
  viewpoint: 'Aussichtspunkt',
};

/** Gipfel aus der eingebauten Liste (ohne Internet) */
export function offlinePeaks(q: string, near: [number, number] | null): Place[] {
  return searchPeaks(q, near, 5).map((p) => ({
    key: `g${p.id}`,
    name: p.name,
    detail: ['Gipfel', p.ele != null ? `${Math.round(p.ele)} m` : null].filter(Boolean).join(' · '),
    lon: p.lon,
    lat: p.lat,
    peak: true,
  }));
}

/**
 * Orte über Photon suchen (OpenStreetMap, kostenlos). Geschickt werden nur der Suchbegriff
 * und die ungefähre Kartenmitte, damit nahe Treffer zuerst kommen.
 */
export async function searchPlaces(q: string, near: [number, number] | null, signal?: AbortSignal): Promise<Place[]> {
  const params = new URLSearchParams({ q, limit: '8', lang: 'de' });
  if (near) {
    params.set('lon', near[0].toFixed(2));
    params.set('lat', near[1].toFixed(2));
  }
  const res = await fetch(`https://photon.komoot.io/api/?${params}`, { signal });
  if (!res.ok) throw new Error(`Photon ${res.status}`);
  const json = (await res.json()) as {
    features?: { geometry: { coordinates: [number, number] }; properties: Record<string, unknown> }[];
  };
  const out: Place[] = [];
  for (const f of json.features ?? []) {
    const p = f.properties;
    const name = (p.name as string) || [p.street, p.housenumber].filter(Boolean).join(' ');
    if (!name) continue;
    const kind = KIND[p.osm_value as string] ?? KIND[p.type as string] ?? null;
    const address = [name, p.street && !name.startsWith(p.street as string) && [p.street, p.housenumber].filter(Boolean).join(' '), [p.postcode, p.city !== name && p.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
    const where = [p.city, p.county, p.state, p.country].filter((x) => x && x !== name) as string[];
    const ext = p.extent as [number, number, number, number] | undefined;
    out.push({
      key: `p${p.osm_type}${p.osm_id}`,
      name,
      address,
      detail: [kind, where.slice(0, 2).join(', ')].filter(Boolean).join(' · '),
      lon: f.geometry.coordinates[0],
      lat: f.geometry.coordinates[1],
      bbox: ext ? [ext[0], ext[3], ext[2], ext[1]] : undefined,
      peak: p.osm_value === 'peak',
    });
  }
  return out;
}
