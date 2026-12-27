import { useMemo } from 'react';

import { getDefault } from './defaults';
import { type Peak, peaksNearLine } from './peaks';
import { type PeakScope, usePeakSwitch } from './peakSwitch';

const NONE: Peak[] = [];

/**
 * Gipfel neben einer Tour oder Strecke ([lon, lat]), so weit wie in der Einstellung „Gipfel neben der Tour bis“.
 * Ein- und ausschaltbar mit dem Berg-Knopf auf der Karte (`PeakButton`).
 */
export function useNearPeaks(line: readonly (readonly number[])[], scope: PeakScope) {
  const { on, toggle } = usePeakSwitch(scope);
  const range = Number(getDefault('peakRange')) || 3;
  const peaks = useMemo(() => (on ? peaksNearLine(line, range) : NONE), [on, line, range]);
  return { on, toggle, peaks };
}
