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

const satellite: StyleSpecification = {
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

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Gewählter Kartentyp, für alle Karten der App gleich und gespeichert. */
export function useMapType() {
  const id = useSyncExternalStore(subscribe, () => current);
  const set = useCallback((next: MapTypeId) => {
    current = next;
    setSetting('mapType', next);
    listeners.forEach((l) => l());
  }, []);
  const type = MAP_TYPES.find((m) => m.id === id) ?? MAP_TYPES[0];
  return { mapType: type, mapStyle: type.style as string | StyleSpecification, setMapType: set };
}
