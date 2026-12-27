import { useState } from 'react';

import { getSetting, setSetting } from './db';

/** Karten mit Berg-Knopf und ob die Gipfel dort anfangs zu sehen sind */
const START = { tour: false, touren: false, strecke: false, aufzeichnen: true, planen: true } as const;
export type PeakScope = keyof typeof START;
export type PeakSwitch = { on: boolean; toggle: () => void };

// 'tourPeaks' heißt die Einstellung der Tourseite seit 00.00.130
const keyOf = (scope: PeakScope) => (scope === 'tour' ? 'tourPeaks' : `peaks:${scope}`);

/** Gipfel auf einer Karte ein- und ausblenden. Die Wahl bleibt je Karte gespeichert. */
export function usePeakSwitch(scope: PeakScope): PeakSwitch {
  const [on, setOn] = useState(() => {
    const v = getSetting(keyOf(scope));
    return v ? v === '1' : START[scope];
  });
  return {
    on,
    toggle: () => {
      setSetting(keyOf(scope), on ? '0' : '1');
      setOn(!on);
    },
  };
}
