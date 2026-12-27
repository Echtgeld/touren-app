import { useState } from 'react';

import { getSetting, setSetting } from './db';

/** Stufen des Berg-Knopfs: aus, nur die Symbole, Symbole mit Name und Höhe */
export type PeakMode = 'aus' | 'ein' | 'namen';
const ALL: readonly PeakMode[] = ['aus', 'ein', 'namen'];

/** Karten mit Berg-Knopf und die Stufe, mit der sie anfangen */
const START = { tour: 'ein', touren: 'aus', strecke: 'aus', aufzeichnen: 'namen', planen: 'namen', gipfel: 'namen', auswahl: 'aus' } as const satisfies Record<string, PeakMode>;
export type PeakScope = keyof typeof START;
export type PeakSwitch = { mode: PeakMode; on: boolean; names: boolean; next: () => void };

/** Stufe des Berg-Knopfs auf einer Karte. Die Wahl bleibt je Karte gespeichert. */
export function usePeakSwitch(scope: PeakScope): PeakSwitch {
  // Die Karte „Gipfel in deiner Nähe“ besteht nur aus Gipfeln, dort gibt es kein „aus“
  const modes = scope === 'gipfel' ? ALL.slice(1) : ALL;
  const key = `peakMode:${scope}`;
  const [mode, setMode] = useState<PeakMode>(() => modes.find((m) => m === getSetting(key)) ?? START[scope]);
  return {
    mode,
    on: mode !== 'aus',
    names: mode === 'namen',
    next: () => {
      const m = modes[(modes.indexOf(mode) + 1) % modes.length];
      setSetting(key, m);
      setMode(m);
    },
  };
}
