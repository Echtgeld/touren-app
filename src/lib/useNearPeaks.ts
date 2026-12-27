import { useMemo, useState } from 'react';

import { getSetting, setSetting } from './db';
import { getDefault } from './defaults';
import { type Peak, peaksNearLine } from './peaks';

const NONE: Peak[] = [];

/**
 * Gipfel neben einer Tour (Einstellung „Gipfel neben der Tour bis“), ein- und ausschaltbar mit dem Berg-Knopf
 * auf der Karte. Die Wahl bleibt gespeichert und gilt für Tourseite und große Ansicht.
 */
export function useNearPeaks(points: readonly { lon: number; lat: number }[]) {
  const [on, setOn] = useState(() => getSetting('tourPeaks') === '1');
  const range = Number(getDefault('peakRange')) || 3;
  const peaks = useMemo(() => (on ? peaksNearLine(points.map((p) => [p.lon, p.lat]), range) : NONE), [on, points, range]);
  return {
    on,
    peaks,
    toggle: () => {
      setSetting('tourPeaks', on ? '0' : '1');
      setOn(!on);
    },
    /** Beschriftung des Knopfs */
    label: on ? 'Gipfel neben der Tour ausblenden' : `Gipfel bis ${range} km neben der Tour zeigen`,
  };
}
