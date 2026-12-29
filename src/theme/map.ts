import type { StyleSpecification } from '@maplibre/maplibre-react-native';
import { useCallback, useSyncExternalStore } from 'react';

import { getSetting, setSetting } from '@/lib/db';

// Kartendaten: OpenStreetMap über OpenFreeMap (kostenlos, ohne Konto) bzw. OpenTopoMap.
// Schriften für Beschriftungen (z. B. Tourenanzahl), auch auf Rasterkarten
export const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf';

const openTopoMap: StyleSpecification = {
  version: 8,
  glyphs: GLYPHS,
  sources: {
    otm: {
      type: 'raster',
      tiles: [
        'https://a.tile.opentopomap.org/{z}/{x}/{y}.png',
        'https://b.tile.opentopomap.org/{z}/{x}/{y}.png',
        'https://c.tile.opentopomap.org/{z}/{x}/{y}.png',
      ],
      tileSize: 256,
      maxzoom: 17,
      attribution: '© OpenStreetMap-Mitwirkende, SRTM | © OpenTopoMap (CC-BY-SA)',
    },
  },
  layers: [{ id: 'otm', type: 'raster', source: 'otm' }],
};

/** Luftbilder ohne Beschriftung, z. B. für die kleinen Vorschaubilder */
const aerial: StyleSpecification = {
  version: 8,
  glyphs: GLYPHS,
  sources: {
    esri: {
      type: 'raster',
      tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
      tileSize: 256,
      maxzoom: 19,
      attribution: 'Bilder © Esri, Maxar, Earthstar Geographics und GIS-Community',
    },
  },
  layers: [{ id: 'esri', type: 'raster', source: 'esri' }],
};

/** Ortsnamen aus OpenStreetMap über dem Luftbild, größere Orte schon von weiter weg */
function placeNames(id: string, classes: string[], minzoom: number, size: [number, number], font = 'Noto Sans Regular') {
  return {
    id: `ort-${id}`,
    type: 'symbol',
    source: 'osm',
    'source-layer': 'place',
    minzoom,
    filter: ['match', ['get', 'class'], classes, true, false],
    layout: {
      'text-field': ['coalesce', ['get', 'name:de'], ['get', 'name:latin'], ['get', 'name']],
      'text-font': [font],
      'text-size': ['interpolate', ['linear'], ['zoom'], minzoom, size[0], 14, size[1]],
      'text-max-width': 8,
      'symbol-sort-key': ['get', 'rank'],
    },
    paint: { 'text-color': '#ffffff', 'text-halo-color': 'rgba(0,0,0,0.75)', 'text-halo-width': 1.4 },
  } as StyleSpecification['layers'][number];
}

const satellite: StyleSpecification = {
  ...aerial,
  sources: {
    ...aerial.sources,
    osm: { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: '© OpenStreetMap-Mitwirkende, OpenMapTiles, OpenFreeMap' },
  },
  layers: [
    ...aerial.layers,
    placeNames('klein', ['hamlet', 'suburb', 'quarter', 'neighbourhood', 'isolated_dwelling'], 12, [11, 13]),
    placeNames('dorf', ['village'], 9.5, [11, 15]),
    placeNames('stadt', ['town'], 7, [12, 18]),
    placeNames('grossstadt', ['city'], 4, [12, 21], 'Noto Sans Bold'),
  ],
};

export const MAP_TYPES = [
  { id: 'standard', label: 'Standard', style: 'https://tiles.openfreemap.org/styles/liberty' },
  { id: 'topo', label: 'Topografisch', style: openTopoMap },
  { id: 'satellit', label: 'Satellit', style: satellite },
  { id: 'hell', label: 'Hell', style: 'https://tiles.openfreemap.org/styles/positron' },
  { id: 'bunt', label: 'Bunt', style: 'https://tiles.openfreemap.org/styles/bright' },
  { id: 'dunkel', label: 'Dunkel', style: 'https://tiles.openfreemap.org/styles/dark' },
] as const;

export type MapTypeId = (typeof MAP_TYPES)[number]['id'];

const listeners = new Set<() => void>();
let current: MapTypeId = (getSetting('mapType') as MapTypeId | null) ?? 'standard';

/** Karten, die ihren eigenen Kartentyp merken. Eine Umstellung dort ändert nur diese Karte. */
export type MapScope = 'aufzeichnen' | 'touren' | 'tour' | 'planen' | 'verlauf' | 'strecke' | 'gipfel' | 'film';
/** Startwert einer Karte, solange dort nichts umgestellt wurde (sonst der Standard aus den Einstellungen) */
const SCOPE_DEFAULT: Partial<Record<MapScope, MapTypeId>> = { planen: 'standard' };
const scoped = new Map<MapScope, MapTypeId | null>();

function scopeValue(scope: MapScope): MapTypeId {
  if (!scoped.has(scope)) scoped.set(scope, (getSetting(`mapType:${scope}`) as MapTypeId | null) || null);
  return scoped.get(scope) ?? SCOPE_DEFAULT[scope] ?? current;
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/**
 * Kartentyp. Ohne scope: der Standard aus den Einstellungen (gespeichert).
 * Mit scope: der Typ dieser einen Karte; umstellen wirkt nur dort.
 */
export function useMapType(scope?: MapScope) {
  const id = useSyncExternalStore(subscribe, () => (scope ? scopeValue(scope) : current));
  const set = useCallback(
    (next: MapTypeId) => {
      if (scope) {
        scoped.set(scope, next);
        setSetting(`mapType:${scope}`, next);
      } else {
        current = next;
        setSetting('mapType', next);
        // Neuer Standard aus den Einstellungen gilt wieder für alle Karten (Planen behält seinen eigenen)
        for (const sc of ['aufzeichnen', 'touren', 'tour', 'verlauf', 'strecke', 'gipfel', 'film'] as MapScope[]) {
          scoped.set(sc, null);
          setSetting(`mapType:${sc}`, '');
        }
      }
      listeners.forEach((l) => l());
    },
    [scope],
  );
  const type = MAP_TYPES.find((m) => m.id === id) ?? MAP_TYPES[0];
  return { mapType: type, mapStyle: type.style as string | StyleSpecification, thumbStyle: (type.id === 'satellit' ? aerial : type.style) as string | StyleSpecification, setMapType: set };
}
